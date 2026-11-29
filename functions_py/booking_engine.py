"""Step 5: when to book a paid Flyvo booking, and which fare to book. Pure logic, no network.

Agreed with Zaid (6 Nov 2026):
- Book the exact flight the customer confirmed (lockedFare.fareKey) with the same baggage; Flyvo covers any rise.
  (Zaid, 27 Nov 2026: Price at payment unknown = the team decides; the engine absorbs a Price rise of at most ₹3,000 or
  15% of the Price at payment, whichever is smaller; anything bigger goes to the team. Rules in price_at_payment.py.)
- Latest booking day: 14 days before departure. Paid within 14 days -> book at once.
  (Zaid, 25 Nov 2026: international 14 days before departure, domestic 7 days. Smart Booking is only sold
  21+ days out for international and 14+ days out for domestic; closer than that the booking is "instant".)
- Book at once on any warning sign: a fare class on the flight shows <= 4 seats (or fewer than the party + 2),
  seats fell since the last check, only 1-2 fare classes left, or the flight was missing from a search.
- Seat checks: more than 30 days out every 3 days, 15-30 days out daily, twice a day when seats are getting low.
  No seat count from TripJack = treat as possibly low: check daily, and (rule mode) don't wait inside 30 days.
- Keep TripJack searches under ~70 per booking (one search per route + date is shared by all its bookings).
- The buy-or-wait model is not trusted yet (trained on US routes). Decision modes:
    "book_now" (default): book as soon as the booking is ready; the simple rule's advice is only recorded.
    "rule": wait with a simple rule (see `rule_advice`) until warnings or the 14-day deadline.
- Far-out bookings (Zaid, 10 Nov 2026, option 3): more than 60 days before departure the engine watches once a week, in
  either mode, and books at once on a warning sign or when TripJack's price has risen by the booking's markup
  (stop-loss). From 60 days the normal mode above decides. Searches more than 60 days out
  don't count against the ~70-search budget. Switch: system_settings/booking_engine.farOutWatch (default on).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import price_at_payment as pp
from pax import Pax

IST = timezone(timedelta(hours=5, minutes=30))

BOOK_BY_DAYS_INTERNATIONAL = 14
BOOK_BY_DAYS_DOMESTIC = 7
BOOK_BY_DAYS = BOOK_BY_DAYS_INTERNATIONAL   # default when the route type is unknown (the earlier, safer day)
LOW_SEATS = 4
FEW_FARE_CLASSES = 2
MAX_LOOKS_PER_BOOKING = 70
FAR_OUT_DAYS = 30
CHECK_EVERY_FAR_S = 3 * 86400
CHECK_EVERY_NEAR_S = 86400
CHECK_EVERY_TIGHT_S = 12 * 3600
CHECK_AFTER_MISSING_S = 2 * 3600
SEATS_TIGHT = 6          # check twice a day once any fare class shows this many seats or fewer
SEAT_CAP = 9             # TripJack shows at most 9 seats ("9" means 9 or more)
HISTORY_KEEP = 60
FAR_WATCH_DAYS = 60       # more than this many days out: watch weekly (no price data beyond ~60 days to justify more)
CHECK_EVERY_WEEK_S = 7 * 86400


@dataclass
class Observation:
    at: float
    found: bool
    price: Optional[float] = None            # per traveller, the fare we would book now
    fare_name: Optional[str] = None
    checkin_kg: Optional[float] = None
    seats: Optional[int] = None              # seats left at the fare we would book (None = not sent)
    seats_by_class: Dict[str, Optional[int]] = field(default_factory=dict)
    fare_classes: int = 0

    def to_dict(self) -> Dict[str, Any]:
        return {"at": self.at, "found": self.found, "price": self.price, "fareName": self.fare_name, "checkinKg": self.checkin_kg,
                "seats": self.seats, "seatsByClass": self.seats_by_class, "fareClasses": self.fare_classes}


@dataclass
class Decision:
    action: str                     # "book" | "wait" | "attention"
    reasons: List[str]
    next_check_at: Optional[float]
    observation: Observation
    fare: Optional[Dict[str, Any]] = None      # the fare to book (server-side record, includes _priceId)
    advice: Optional[Dict[str, Any]] = None    # what the simple rule would do (recorded in book_now mode)


# ---------------------------------------------------------------------------
# dates
# ---------------------------------------------------------------------------
def today_ist(now: float) -> date:
    return datetime.fromtimestamp(now, IST).date()


def lead_days(travel_date: str, now: float) -> int:
    return (date.fromisoformat(travel_date) - today_ist(now)).days


def is_domestic(booking: Dict[str, Any]) -> bool:
    return str(booking.get("airType") or "").strip().lower() == "domestic"


def book_by_days(booking: Dict[str, Any]) -> int:
    """Latest booking day, in days before departure: 7 for domestic, 14 for international or unknown."""
    return BOOK_BY_DAYS_DOMESTIC if is_domestic(booking) else BOOK_BY_DAYS_INTERNATIONAL


def book_by(travel_date: str, days: int = BOOK_BY_DAYS) -> str:
    return (date.fromisoformat(travel_date) - timedelta(days=days)).isoformat()


def party_size(booking: Dict[str, Any]) -> int:
    try:
        n = int(booking.get("paxCount") or 0)
    except (TypeError, ValueError):
        n = 0
    return max(1, n or len(booking.get("passengerList") or []) or 1)


def pax_of(booking: Dict[str, Any]) -> Pax:
    """Adults, children and infants on a booking, from each traveller's `type` (ADULT when it isn't set). If the traveller
    list is shorter than paxCount (details not all entered yet), the missing ones count as adults."""
    counts = {"ADULT": 0, "CHILD": 0, "INFANT": 0}
    for p in booking.get("passengerList") or []:
        t = str((p or {}).get("type") or "ADULT").strip().upper()
        counts[t if t in counts else "ADULT"] += 1
    counts["ADULT"] += max(0, party_size(booking) - sum(counts.values()))
    return Pax(counts["ADULT"], counts["CHILD"], counts["INFANT"])


# ---------------------------------------------------------------------------
# finding the customer's flight and fare in a search
# ---------------------------------------------------------------------------
def _checkin_kg(fare: Dict[str, Any]) -> Optional[float]:
    return ((fare.get("baggage") or {}).get("checkin") or {}).get("kg")


def choose_fare(flight: Dict[str, Any], locked: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Same fare type with at least the baggage the customer locked; else the cheapest fare with that baggage."""
    want_kg = locked.get("checkinKg")
    want_kg = float(want_kg) if isinstance(want_kg, (int, float)) else 0.0

    def fits(f):
        kg = _checkin_kg(f)
        return want_kg <= 0 or (kg is not None and kg >= want_kg)

    fares = [f for f in (flight.get("fares") or []) if fits(f)]
    same = [f for f in fares if locked.get("fareName") and f.get("fareName") == locked.get("fareName")]
    pool = same or fares
    return min(pool, key=lambda f: f.get("total") or 0) if pool else None


def observe(flights: List[Dict[str, Any]], locked: Dict[str, Any], party: int, now: float):
    flight = next((f for f in flights if f.get("key") == locked.get("fareKey")), None)
    if not flight:
        return Observation(at=now, found=False), None, None
    fare = choose_fare(flight, locked)
    by_class: Dict[str, Optional[int]] = {}
    for f in flight.get("fares") or []:
        name = f.get("fareName") or "fare"
        s = f.get("seatsLeft")
        prev = by_class.get(name)
        by_class[name] = s if prev is None else (max(prev, s) if s is not None else prev)
    obs = Observation(at=now, found=True, price=(fare or {}).get("perAdult"), fare_name=(fare or {}).get("fareName"),
                      checkin_kg=_checkin_kg(fare) if fare else None, seats=(fare or {}).get("seatsLeft"),
                      seats_by_class=by_class, fare_classes=len(by_class))
    return obs, flight, fare


# ---------------------------------------------------------------------------
# warning signs and advice
# ---------------------------------------------------------------------------
def warning_signs(obs: Observation, history: List[Dict[str, Any]], party: int) -> List[str]:
    out = []
    low = max(LOW_SEATS, party + 2 - 1)            # "<= 4 seats, or fewer than the party + 2"
    shown = [s for s in obs.seats_by_class.values() if isinstance(s, int)]
    if any(s <= low for s in shown):
        out.append(f"A fare class shows {min(shown)} seat(s) left")
    if obs.fare_classes and obs.fare_classes <= FEW_FARE_CLASSES:
        out.append(f"Only {obs.fare_classes} fare class(es) left on the flight")
    prev = next((h for h in reversed(history) if h.get("found")), None)
    if prev and isinstance(prev.get("seats"), int) and isinstance(obs.seats, int) and prev.get("fareName") == obs.fare_name \
            and obs.seats < prev["seats"] and prev["seats"] <= SEAT_CAP:
        if not (prev["seats"] == SEAT_CAP and obs.seats == SEAT_CAP):
            out.append(f"Seats fell from {prev['seats']} to {obs.seats} since the last check")
    if any(not h.get("found") for h in history[-5:]):
        out.append("The flight was missing from a recent search")
    return out


def rule_advice(obs: Observation, history: List[Dict[str, Any]], lead: int, book_by_days: int = BOOK_BY_DAYS) -> Dict[str, Any]:
    """Simple, untested waiting rule (used only in "rule" mode; recorded otherwise for later evaluation)."""
    seen = [h["price"] for h in history if h.get("found") and isinstance(h.get("price"), (int, float))]
    lowest = min(seen) if seen else None
    if obs.seats is None and lead <= FAR_OUT_DAYS:
        # Agreed: a missing seat count could mean few seats, so don't keep waiting once inside 30 days.
        return {"wait": False, "note": "TripJack doesn't show how many seats are left at this fare; not waiting inside 30 days", "lowestSeen": lowest}
    if lead > FAR_OUT_DAYS:
        return {"wait": True, "note": f"{lead} days out: more than {FAR_OUT_DAYS}, keep watching", "lowestSeen": lowest}
    if lead > book_by_days and lowest is not None and obs.price is not None and obs.price > lowest * 1.03:
        return {"wait": True, "note": f"₹{obs.price:,.0f} is above the lowest seen (₹{lowest:,.0f}); watch daily", "lowestSeen": lowest}
    return {"wait": False, "note": "At or near the lowest fare seen, or close to departure", "lowestSeen": lowest}


def next_check(lead: int, obs: Observation, now: float) -> float:
    shown = [s for s in obs.seats_by_class.values() if isinstance(s, int)]
    if not obs.found:
        return now + CHECK_AFTER_MISSING_S
    if any(s <= SEATS_TIGHT for s in shown):
        return now + CHECK_EVERY_TIGHT_S
    if lead > FAR_WATCH_DAYS:      # far out: weekly, but never past the day it reaches 60 days out
        return min(now + CHECK_EVERY_WEEK_S, now + (lead - FAR_WATCH_DAYS) * 86400)
    if obs.seats is None:          # seat count not sent: check daily even when far out
        return now + CHECK_EVERY_NEAR_S
    return now + (CHECK_EVERY_FAR_S if lead > FAR_OUT_DAYS else CHECK_EVERY_NEAR_S)


# ---------------------------------------------------------------------------
# the decision
# ---------------------------------------------------------------------------
def far_out(lead: int, far_watch: bool = True) -> bool:
    return bool(far_watch) and lead > FAR_WATCH_DAYS


def decide(booking: Dict[str, Any], flights: List[Dict[str, Any]], now: float, mode: str = "book_now",
           far_watch: bool = True, settings: Optional[Dict[str, Any]] = None) -> Decision:
    """The whole booking decision: book, wait, or hand to the team ("attention"). What it returns is what happens;
    the runner only re-checks the Price rise cap on TripJack's reviewed price just before booking.
    booking["priceAtPayment"] is the team-only record (price_at_payment.py); settings = system_settings/booking_engine."""
    locked = booking.get("lockedFare") or {}
    engine = booking.get("engine") or {}
    history = list(engine.get("history") or [])
    party = pax_of(booking).seats       # infants sit on an adult's lap: they don't need a seat
    lead = lead_days(booking["travelDate"], now)
    obs, flight, fare = observe(flights, locked, party, now)
    pap = pp.read(booking.get("priceAtPayment"))
    if pap is None:   # Price at payment unknown: the team decides (Zaid, 27 Nov 2026)
        return Decision("attention", [pp.UNKNOWN], None, obs)

    if not obs.found:
        misses = sum(1 for h in history[-3:] if not h.get("found"))
        if misses >= 1:
            return Decision("attention", ["The flight was missing from two searches in a row: it may be sold out or cancelled. "
                                          "Offer the customer the closest flight at no extra cost or a full refund."], None, obs)
        return Decision("wait", ["The flight was missing from this search; checking again in 2 hours and booking as soon as it is back"],
                        next_check(lead, obs, now), obs)
    if not fare:
        return Decision("attention", ["No fare on this flight has the baggage the customer paid for"], None, obs)

    days = book_by_days(booking)
    advice = rule_advice(obs, history, lead, days)
    reasons: List[str] = []
    plan = (booking.get("bookingPlan") or {}).get("mode")
    if plan == "instant":
        reasons.append("Book now booking (too close to departure for Smart Booking, or a route we can't watch): book at once")
    if lead <= days:
        reasons.append(f"{lead} days to departure: the latest booking day ({days} days before, "
                       f"{'domestic' if days == BOOK_BY_DAYS_DOMESTIC else 'international'}) has come")
    reasons += warning_signs(obs, history, party)
    if float(engine.get("looks") or 0) >= MAX_LOOKS_PER_BOOKING:
        reasons.append(f"Search budget for this booking reached (~{MAX_LOOKS_PER_BOOKING} searches)")
    stop = pp.stop_loss_reason(pap, fare.get("total"))
    if far_out(lead, far_watch):
        if stop:
            reasons.append(stop)
        if not reasons:
            note = f"{lead} days to departure: watching weekly until {FAR_WATCH_DAYS} days before (books earlier only on a warning sign or the stop-loss)"
            return Decision("wait", [note], next_check(lead, obs, now), obs, fare, {**advice, "wait": True, "note": note})
    elif mode != "rule":
        reasons.append("Decision mode is 'book now' (the buy-or-wait model isn't validated for these routes yet)")
    else:
        if not advice["wait"]:
            reasons.append(advice["note"])
        if stop:
            reasons.append(stop)

    if not reasons:
        return Decision("wait", [advice["note"]], next_check(lead, obs, now), obs, fare, advice)
    too_high = pp.cap_reason(pap, fare.get("total"), settings)
    if too_high:   # a bigger rise than the engine may absorb: the team decides instead of booking
        return Decision("attention", [too_high], None, obs, fare, advice)
    return Decision("book", reasons, None, obs, fare, advice)


def append_history(engine: Dict[str, Any], obs: Observation, note: str = "") -> List[Dict[str, Any]]:
    h = list(engine.get("history") or [])
    row = obs.to_dict()
    if note:
        row["note"] = note[:200]
    h.append(row)
    return h[-HISTORY_KEEP:]


# ---------------------------------------------------------------------------
# passengers for TripJack
# ---------------------------------------------------------------------------
_ISO3_TO_2 = {"IND": "IN", "ARE": "AE", "SAU": "SA", "QAT": "QA", "OMN": "OM", "KWT": "KW", "BHR": "BH", "GBR": "GB", "USA": "US",
              "PAK": "PK", "BGD": "BD", "LKA": "LK", "NPL": "NP", "PHL": "PH", "CAN": "CA", "AUS": "AU", "SGP": "SG", "MYS": "MY"}
_NAMES = {"india": "IN", "united arab emirates": "AE", "uae": "AE", "saudi arabia": "SA", "qatar": "QA", "oman": "OM",
          "kuwait": "KW", "bahrain": "BH", "united kingdom": "GB", "united states": "US"}
_PLACEHOLDERS = {"traveler", "traveller", "lead", "guest", "on file", ""}
_TITLES = {"MR": "Mr", "MRS": "Mrs", "MS": "Ms", "MISS": "Ms", "MSTR": "Master", "MASTER": "Master"}


def nationality_code(raw: Any) -> Optional[str]:
    s = str(raw or "").strip()
    if not s:
        return None
    import re
    m = re.search(r"\(([A-Za-z]{3})\)", s)
    if m and m.group(1).upper() in _ISO3_TO_2:
        return _ISO3_TO_2[m.group(1).upper()]
    if len(s) == 2 and s.isalpha():
        return s.upper()
    if s.upper() in _ISO3_TO_2:
        return _ISO3_TO_2[s.upper()]
    return _NAMES.get(s.lower().split("(")[0].strip())


def _iso(d: Any) -> Optional[str]:
    try:
        return date.fromisoformat(str(d)[:10]).isoformat()
    except (TypeError, ValueError):
        return None


def travellers_for_tripjack(booking: Dict[str, Any], international: bool) -> (List[Dict[str, Any]], List[str]):
    """Returns (travellerInfo, problems). Never books with placeholder names or a missing passport abroad."""
    out, problems = [], []
    pax = booking.get("passengerList") or []
    if not pax:
        problems.append("No traveller details on the booking")
    for i, p in enumerate(pax, 1):
        first, last = str(p.get("firstName") or "").strip(), str(p.get("lastName") or "").strip()
        if first.lower().split(" ")[0] in _PLACEHOLDERS or last.lower() in _PLACEHOLDERS or not first or not last:
            problems.append(f"Traveller {i}: real first and last name missing")
        row = {"ti": _TITLES.get(str(p.get("title") or "").strip().upper().rstrip("."), "Mr"), "pt": str(p.get("type") or "ADULT").upper(),
               "fN": first, "lN": last}
        dob = _iso(p.get("dob"))
        if dob:
            row["dob"] = dob
        elif row["pt"] in ("CHILD", "INFANT") and not international:   # abroad, the check below already asks for it
            problems.append(f"Traveller {i}: date of birth missing (TripJack needs it for every child and infant)")
        if international:
            num = str(p.get("passportNumber") or "").strip()
            exp = _iso(p.get("passportExpiry"))
            nat = nationality_code(p.get("nationality") or booking.get("nationality"))
            if not num or num.lower() in _PLACEHOLDERS:
                problems.append(f"Traveller {i}: passport number missing")
            if not exp:
                problems.append(f"Traveller {i}: passport expiry missing")
            if not nat:
                problems.append(f"Traveller {i}: nationality not recognised")
            if not dob:
                problems.append(f"Traveller {i}: date of birth missing")
            row.update({"pNum": num, "eD": exp, "pNat": nat})
        out.append(row)
    return out, problems


def delivery_info(booking: Dict[str, Any]) -> (Dict[str, List[str]], List[str]):
    import re
    email = str(booking.get("email") or "").strip()
    phone = re.sub(r"[^\d+]", "", str(booking.get("phone") or ""))
    problems = []
    if "@" not in email:
        problems.append("Customer email missing")
    if len(re.sub(r"\D", "", phone)) < 8:
        problems.append("Customer phone missing")
    return {"emails": [email], "contacts": [phone]}, problems
