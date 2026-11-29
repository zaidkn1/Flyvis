"""TripJack search for the customer-facing fare service.

Turns one TripJack /fms/v1/air-search-all reply into a short list of economy flights that the
website can show: one entry per flight (its cheapest economy fare), with baggage, seats left and
TripJack's notes. Field names follow flight_ml_collector/tripjack_client.py.

Never invents values: anything TripJack does not send stays None / empty.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional

import requests

from pax import Pax

TEST_BASE_URL = "https://apitest.tripjack.com"


class TripjackError(RuntimeError):
    pass


def search(api_key: str, origin: str, destination: str, travel_date: str, adults: Any = 1,
           base_url: str = TEST_BASE_URL, timeout: int = 40, session: Optional[requests.Session] = None) -> Dict[str, Any]:
    """One TripJack search (one "look") for a route and date, economy only. `adults` is a count of adults, or a Pax
    (adults, children, infants): TripJack then prices each passenger type."""
    payload = {
        "searchQuery": {
            "cabinClass": "ECONOMY",
            "paxInfo": Pax.of(adults).info(),
            "routeInfos": [{
                "fromCityOrAirport": {"code": origin.upper()},
                "toCityOrAirport": {"code": destination.upper()},
                "travelDate": travel_date,
            }],
            "searchPreferences": {},
        }
    }
    s = session or requests.Session()
    resp = s.post(f"{base_url.rstrip('/')}/fms/v1/air-search-all", json=payload, timeout=timeout,
                  headers={"apikey": api_key.strip(), "Content-Type": "application/json", "User-Agent": "Flyvis-FareService/1.0"})
    if resp.status_code >= 400:
        raise TripjackError(f"TripJack HTTP {resp.status_code}")
    data = resp.json()
    status = data.get("status") or {}
    if not status.get("success", False):
        msgs = "; ".join(str(e.get("message", "")) for e in (data.get("errors") or []) if isinstance(e, dict))
        raise TripjackError(f"TripJack search failed: {msgs or 'unknown error'}")
    return data


# ---------------------------------------------------------------------------
# baggage
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class Baggage:
    text: Optional[str]
    kg: Optional[float]
    pieces: Optional[int]

    def to_dict(self) -> Dict[str, Any]:
        return {"text": self.text, "kg": self.kg, "pieces": self.pieces}


_NONE_WORDS = {"", "none", "n/a", "na", "nil", "0", "0 kg", "0kg", "no baggage"}


def parse_baggage(raw: Any) -> Baggage:
    """'30 Kg' -> 30 kg; '2 Piece, 23 Kilogram each' -> 2 pieces, 46 kg; 'None' -> 0 kg; missing -> unknown."""
    if raw is None:
        return Baggage(None, None, None)
    text = str(raw).strip()
    if text.lower() in _NONE_WORDS:
        return Baggage(text or None, 0.0, 0)
    pieces = None
    m = re.search(r"(\d+)\s*(?:piece|pc)s?", text, re.I)
    if m:
        pieces = int(m.group(1))
    kg = None
    m_each = re.search(r"(\d+(?:\.\d+)?)\s*(?:kg|kilo(?:gram)?s?)\s*(?:each|per\s*piece)", text, re.I)
    m_kg = re.search(r"(\d+(?:\.\d+)?)\s*(?:kg|kilo(?:gram)?s?)\b", text, re.I)
    if m_each:
        kg = float(m_each.group(1)) * (pieces or 1)
    elif m_kg:
        kg = float(m_kg.group(1))
    return Baggage(text, kg, pieces)


# ---------------------------------------------------------------------------
# notes ("International partner booking: ...", etc.)
# ---------------------------------------------------------------------------
# TripJack's exact field for these notes is still to be confirmed from a real reply; we look in the
# places notes usually travel and keep every distinct line once.
_NOTE_KEYS = ("notes", "note", "msri", "sri", "messages", "message", "remarks", "terms", "info", "fareRuleInformation")
_INTERNAL_PATTERNS = (re.compile(r"\bvoid", re.I),)


def _collect_text(value: Any, out: List[str]) -> None:
    if value is None:
        return
    if isinstance(value, str):
        for line in re.split(r"[\r\n]+", value):
            line = re.sub(r"\s+", " ", line).strip()
            if len(line) > 3:
                out.append(line)
    elif isinstance(value, list):
        for v in value:
            _collect_text(v, out)
    elif isinstance(value, dict):
        for k in ("text", "message", "msg", "note", "description", "value"):
            if k in value:
                _collect_text(value[k], out)


def extract_notes(*containers: Dict[str, Any]) -> Dict[str, List[str]]:
    """Return {'customer': [...], 'internal': [...]} with duplicates removed (order kept)."""
    raw: List[str] = []
    for c in containers:
        if not isinstance(c, dict):
            continue
        for k in _NOTE_KEYS:
            if k in c:
                _collect_text(c[k], raw)
    seen, customer, internal = set(), [], []
    for line in raw:
        key = line.lower()
        if key in seen:
            continue
        seen.add(key)
        (internal if any(p.search(line) for p in _INTERNAL_PATTERNS) else customer).append(line)
    return {"customer": customer, "internal": internal}


# ---------------------------------------------------------------------------
# offers
# ---------------------------------------------------------------------------
def _num(v: Any) -> Optional[float]:
    try:
        f = float(v)
        return f if f == f else None
    except (TypeError, ValueError):
        return None


def _int(v: Any) -> Optional[int]:
    f = _num(v)
    return int(f) if f is not None else None


def _fd_of(fd: Dict[str, Any], ptype: str) -> Dict[str, Any]:
    """The fare block of one passenger type; for adults, any block if TripJack names it otherwise (as before)."""
    block = fd.get(ptype)
    if not block and ptype == "ADULT":
        block = next((v for v in fd.values() if isinstance(v, dict)), None)
    return block or {}


def _sum_fare(fd: Dict[str, Any], key: str, pax: Any = 1) -> Optional[float]:
    """The party's total for one fare field (TF, BF, TAF). TripJack gives each passenger TYPE's fare for ONE passenger of
    that type, so the party total is adults x adult fare + children x child fare + infants x infant fare. None if a type
    in the party has no fare (then the party can't be priced and the option is dropped)."""
    p = Pax.of(pax)
    total = 0.0
    for ptype, n in (("ADULT", p.adults), ("CHILD", p.children), ("INFANT", p.infants)):
        if not n:
            continue
        v = _num((_fd_of(fd, ptype).get("fC") or {}).get(key))
        if v is None:
            return None
        total += v * n
    return round(total, 2)


def _per_type(fd: Dict[str, Any], ptype: str, pax: Any) -> Optional[float]:
    """One passenger's fare of this type (None when the party has none of that type)."""
    p = Pax.of(pax)
    if not {"ADULT": p.adults, "CHILD": p.children, "INFANT": p.infants}[ptype]:
        return None
    return _num((_fd_of(fd, ptype).get("fC") or {}).get("TF"))


def _segment(s: Dict[str, Any]) -> Dict[str, Any]:
    fd = s.get("fD") or {}
    ai = fd.get("aI") or {}
    oai = fd.get("oAI") or {}
    code = str(ai.get("code") or "").strip().upper()
    num = str(fd.get("fN") or "").strip()
    return {
        "from": (s.get("da") or {}).get("code"),
        "to": (s.get("aa") or {}).get("code"),
        "fromTerminal": (s.get("da") or {}).get("terminal"),
        "toTerminal": (s.get("aa") or {}).get("terminal"),
        "departure": s.get("dt"),
        "arrival": s.get("at"),
        "durationMin": _int(s.get("duration")),
        "airline": ai.get("name"),
        "airlineCode": code or None,
        "operatingAirlineCode": (str(oai.get("code") or "").strip().upper() or None),
        "flightNumber": f"{code} {num}".strip() or None,
        "equipment": fd.get("eT"),
    }


def flight_key(segments: List[Dict[str, Any]]) -> str:
    """Identity of a flight: every segment's flight number + first departure. Used to match the exact flight later."""
    nums = "+".join((seg.get("flightNumber") or "?").replace(" ", "") for seg in segments)
    return f"{nums}@{segments[0].get('departure') if segments else ''}"


def _minutes_between(a: Optional[str], b: Optional[str]) -> Optional[int]:
    from datetime import datetime
    try:
        return int((datetime.fromisoformat(b) - datetime.fromisoformat(a)).total_seconds() // 60)
    except (TypeError, ValueError):
        return None


def _fare_option(price: Dict[str, Any], item: Dict[str, Any], adults: Any) -> Optional[Dict[str, Any]]:
    pax = Pax.of(adults)
    fd = price.get("fd") or {}
    adult = _fd_of(fd, "ADULT")
    if str(adult.get("cc") or "ECONOMY").upper() != "ECONOMY":
        return None
    total = _sum_fare(fd, "TF", pax)
    if total is None or total <= 0:
        return None
    bi = adult.get("bI") or {}
    checkin, cabin_bag = parse_baggage(bi.get("iB")), parse_baggage(bi.get("cB"))
    notes = extract_notes(price, item, adult)
    rt = adult.get("rT")
    return {
        "total": total,                                   # the whole party
        "perAdult": _per_type(fd, "ADULT", pax),          # one adult's fare: the price shown per traveller
        "perChild": _per_type(fd, "CHILD", pax),
        "perInfant": _per_type(fd, "INFANT", pax),
        "party": pax.counts(),
        "base": _sum_fare(fd, "BF", pax),
        "taxes": _sum_fare(fd, "TAF", pax),
        "currency": "INR",
        "fareName": price.get("fareIdentifier"),
        "refundable": (None if rt is None else bool(_int(rt))),
        "baggage": {"checkin": checkin.to_dict(), "cabin": cabin_bag.to_dict()},
        "seatsLeft": _int(adult.get("sR")),
        "notes": notes["customer"],
        "_priceId": price.get("id"),
        "_internalNotes": notes["internal"],
    }


def parse_offers(reply: Dict[str, Any], adults: Any = 1) -> List[Dict[str, Any]]:
    """One record per flight. `fares` holds its economy fares (cheapest first, so baggage choices are real
    fares, never estimates); the top-level fare/baggage/seatsLeft/notes describe the cheapest one."""
    trips = ((reply.get("searchResult") or {}).get("tripInfos") or {}).get("ONWARD") or []
    flights: Dict[str, Dict[str, Any]] = {}
    for item in trips:
        segs_raw = item.get("sI") or []
        if not segs_raw:
            continue
        segments = [_segment(s) for s in segs_raw]
        key = flight_key(segments)
        options = [o for o in (_fare_option(p, item, adults) for p in (item.get("totalPriceList") or [])) if o]
        if not options:
            continue
        flight = flights.get(key)
        if flight is None:
            flight = flights[key] = {
                "key": key,
                "airline": segments[0]["airline"],
                "airlineCode": segments[0]["airlineCode"],
                "flightNumbers": [s["flightNumber"] for s in segments],
                "from": segments[0]["from"],
                "to": segments[-1]["to"],
                "departure": segments[0]["departure"],
                "arrival": segments[-1]["arrival"],
                "durationMin": (_minutes_between(segments[0]["departure"], segments[-1]["arrival"])
                                or sum(s["durationMin"] or 0 for s in segments) or None),
                "stops": len(segments) - 1,
                "layovers": [{"airport": segments[i]["to"], "minutes": _minutes_between(segments[i]["arrival"], segments[i + 1]["departure"])}
                             for i in range(len(segments) - 1)],
                "segments": segments,
                "fares": [],
            }
        flight["fares"].extend(options)
    out = []
    for flight in flights.values():
        seen, fares = set(), []
        for f in sorted(flight["fares"], key=lambda f: f["total"]):
            sig = (f["total"], f["fareName"], f["baggage"]["checkin"]["text"], f["refundable"])
            if sig not in seen:
                seen.add(sig)
                f["index"] = len(fares)
                fares.append(f)
        flight["fares"] = fares
        cheapest = fares[0]
        flight.update({"fare": {k: cheapest[k] for k in ("total", "perAdult", "perChild", "perInfant", "party", "base", "taxes", "currency",
                                                       "fareName", "refundable")},
                       "baggage": cheapest["baggage"], "seatsLeft": cheapest["seatsLeft"], "notes": cheapest["notes"]})
        out.append(flight)
    return sorted(out, key=lambda f: (f["fare"]["total"], f["departure"] or ""))


def public_view(value: Any) -> Any:
    """What the website may see: drop server-only fields (names starting with "_") at every level."""
    if isinstance(value, dict):
        return {k: public_view(v) for k, v in value.items() if not str(k).startswith("_")}
    if isinstance(value, list):
        return [public_view(v) for v in value]
    return value


# ---------------------------------------------------------------------------
# review: the chosen fare, re-priced by TripJack, with its rules ("Good to know")
# ---------------------------------------------------------------------------
def review(api_key: str, price_id: str, base_url: str = TEST_BASE_URL, timeout: int = 30,
           session: Optional[requests.Session] = None) -> Dict[str, Any]:
    """TripJack /fms/v1/review for one price ID: latest price, baggage, fare rules and a bookingId (valid ~30 min)."""
    s = session or requests.Session()
    resp = s.post(f"{base_url.rstrip('/')}/fms/v1/review", json={"priceIds": [price_id]}, timeout=timeout,
                  headers={"apikey": api_key.strip(), "Content-Type": "application/json", "User-Agent": "Flyvis-FareService/1.0"})
    if resp.status_code >= 400:
        raise TripjackError(f"TripJack HTTP {resp.status_code}")
    data = resp.json()
    status = data.get("status") or {}
    if not status.get("success", False):
        msgs = "; ".join(str(e.get("message", "")) for e in (data.get("errors") or []) if isinstance(e, dict))
        raise TripjackError(f"TripJack review failed: {msgs or 'unknown error'}")
    return data


# Lines about TripJack itself, agent fees or ticket voiding are for Flyvis staff, not customers.
_INTERNAL_RULE = re.compile(r"\bvoid|tripjack|\bagent\b|management fee|\bcommission", re.I)
_SMALL_PRINT = re.compile(r"^please note:?\s*fare rules are subject to change without any notice\.?$", re.I)

# TripJack / airline wording -> plain Flyvis wording. Anything not listed is shown as sent (tidied).
_REWORD = [
    (re.compile(r"^\+?\s*difference in fare\s*\+?\s*taxes\.?$", re.I), "plus any difference in fare and taxes."),
    (re.compile(r"^only statutory taxes will be refunded\.?$", re.I), "Only government taxes are refunded."),
    (re.compile(r"^paid seat\.?$", re.I), "Seat selection is paid."),
    (re.compile(r"^free seat\.?$", re.I), "Seat selection is free."),
    (re.compile(r"^refundable subject to cancellation penalty\.?$", re.I), "Refundable, minus the airline's cancellation fee."),
    (re.compile(r"^non[- ]?refundable\.?$", re.I), "Not refundable."),
    (re.compile(r"^not permitted\.?$|^not allowed\.?$", re.I), "Not allowed."),
]

RULE_TITLES = {"CANCELLATION": "Cancellation", "DATECHANGE": "Date change", "NO_SHOW": "If you miss the flight",
               "SEAT_CHARGEABLE": "Seats"}
RULE_ORDER = ["CANCELLATION", "DATECHANGE", "NO_SHOW", "SEAT_CHARGEABLE"]


def _tidy(line: str) -> str:
    line = re.sub(r"\s+", " ", line).strip(" .;")
    for pat, text in _REWORD:
        if pat.match(line):
            return text
    return (line[:1].upper() + line[1:] + ".") if line else ""


def _hours_text(h: float) -> str:
    if h >= 48 and h % 24 == 0:
        return f"{int(h // 24)} days"
    return f"{int(h)} hour{'s' if int(h) != 1 else ''}"


def _window(kind: str, st: Any, et: Any) -> Optional[str]:
    """st/et = hours before departure the rule applies between (et 8760 = a year: no upper limit)."""
    if kind == "NO_SHOW":
        return None
    s, e = _num(st), _num(et)
    if s is None or e is None:
        return None
    open_end = e >= 24 * 300
    if s <= 0 and open_end:
        return None
    if open_end:
        return f"Up to {_hours_text(s)} before departure"
    if s <= 0:
        return f"Within {_hours_text(e)} of departure"
    return f"Between {_hours_text(e)} and {_hours_text(s)} before departure"


def _money(v: Optional[float]) -> str:
    return f"₹{int(round(v)):,}"


def parse_rules(tfr: Dict[str, Any]) -> Dict[str, Any]:
    """TripJack fareRuleInformation.tfr -> {'rules': [{kind,title,items:[{when,text}]}], 'smallPrint': [...], 'internal': [...]}"""
    rules, small, internal = [], [], []
    kinds = [k for k in RULE_ORDER if k in (tfr or {})] + [k for k in (tfr or {}) if k not in RULE_ORDER]
    for kind in kinds:
        items_out = []
        for item in (tfr.get(kind) or []):
            if not isinstance(item, dict):
                continue
            lines = []
            for raw in re.split(r"__nls__|[\r\n]+", str(item.get("policyInfo") or "")):
                raw = raw.strip()
                if not raw:
                    continue
                if _INTERNAL_RULE.search(raw):
                    internal.append(raw)
                elif _SMALL_PRINT.match(raw):
                    small.append("Airline rules can change without notice.")
                else:
                    lines.append(_tidy(raw))
            fee = _num(item.get("amount"))         # the airline's fee; item["additionalFee"] is TripJack's and stays internal
            if item.get("additionalFee") not in (None, 0, 0.0, "0"):
                internal.append(f"{kind} TripJack fee {item.get('additionalFee')}")
            text = " ".join(l for l in lines if l)
            if fee is not None and fee > 0:
                rest = text if text.startswith("plus") else (text and f"— {text}")
                text = f"Airline fee {_money(fee)} {rest}".strip()
            elif text.startswith("plus"):
                text = "No airline fee, " + text
            if text:
                entry = {"when": _window(kind, item.get("st"), item.get("et")), "text": text}
                if entry not in items_out:
                    items_out.append(entry)
        if items_out:
            rules.append({"kind": kind, "title": RULE_TITLES.get(kind, kind.replace("_", " ").title()), "items": items_out})
    return {"rules": rules, "smallPrint": list(dict.fromkeys(small)), "internal": internal}


def parse_review(reply: Dict[str, Any], adults: Any = 1) -> Dict[str, Any]:
    """TripJack review reply -> what the review screen needs. Server-only fields start with '_'."""
    pax = Pax.of(adults)
    trip = ((reply.get("tripInfos") or [{}])[0]) or {}
    price = ((trip.get("totalPriceList") or [{}])[0]) or {}
    fd = price.get("fd") or {}
    adult = _fd_of(fd, "ADULT")
    total_fc = ((reply.get("totalPriceInfo") or {}).get("totalFareDetail") or {}).get("fC") or {}
    total = _num(total_fc.get("TF")) or _sum_fare(fd, "TF", pax)     # TripJack's own total already covers the whole party
    bi = adult.get("bI") or {}
    segments = [_segment(s) for s in (trip.get("sI") or [])]
    rules = parse_rules((price.get("fareRuleInformation") or {}).get("tfr") or {})
    notes = extract_notes(price, trip, adult)
    customer_notes = [re.sub(r"\bsuppliers?\b", "airline", n, flags=re.I) for n in notes["customer"] if not _INTERNAL_RULE.search(n)]
    internal = notes["internal"] + [n for n in notes["customer"] if _INTERNAL_RULE.search(n)] + rules["internal"]
    rt = adult.get("rT")
    cond = reply.get("conditions") or {}
    return {
        "key": flight_key(segments) if segments else None,
        "flightNumbers": [s["flightNumber"] for s in segments],
        "fare": {"total": total, "perAdult": _per_type(fd, "ADULT", pax), "perChild": _per_type(fd, "CHILD", pax),
                 "perInfant": _per_type(fd, "INFANT", pax), "party": pax.counts(),
                 "base": _num(total_fc.get("BF")) or _sum_fare(fd, "BF", pax), "taxes": _num(total_fc.get("TAF")) or _sum_fare(fd, "TAF", pax),
                 "currency": "INR", "fareName": price.get("fareIdentifier"),
                 "refundable": (None if rt is None else bool(_int(rt)))},
        "baggage": {"checkin": parse_baggage(bi.get("iB")).to_dict(), "cabin": parse_baggage(bi.get("cB")).to_dict()},
        "rules": rules["rules"],
        "smallPrint": rules["smallPrint"],
        "notes": customer_notes,
        "sessionSeconds": _int(cond.get("st")),
        "_bookingId": reply.get("bookingId"),
        "_priceId": price.get("id"),
        "_internalNotes": internal,
    }


# ---------------------------------------------------------------------------
# booking (step 5). TripJack's terms: never repeat a book call after an error or timeout; check the
# booking's status first (booking_details), because the first call may have gone through.
# ---------------------------------------------------------------------------
def book(api_key: str, booking_id: str, travellers: List[Dict[str, Any]], delivery: Dict[str, List[str]], amount: float,
         base_url: str = TEST_BASE_URL, timeout: int = 60, session: Optional[requests.Session] = None) -> Dict[str, Any]:
    """/oms/v1/air/book for a reviewed fare (bookingId from review, valid ~30 min). Paid from the TripJack wallet."""
    s = session or requests.Session()
    payload = {"bookingId": booking_id, "travellerInfo": travellers, "deliveryInfo": delivery,
               "paymentInfos": [{"amount": round(float(amount), 2)}]}
    resp = s.post(f"{base_url.rstrip('/')}/oms/v1/air/book", json=payload, timeout=timeout,
                  headers={"apikey": api_key.strip(), "Content-Type": "application/json", "User-Agent": "Flyvis-BookingEngine/1.0"})
    try:
        data = resp.json()
    except ValueError:
        raise TripjackError(f"TripJack book: HTTP {resp.status_code}, unreadable reply")
    status = data.get("status") or {}
    if resp.status_code >= 400 or not status.get("success", False):
        msgs = "; ".join(str(e.get("message", "")) for e in (data.get("errors") or []) if isinstance(e, dict))
        raise TripjackError(f"TripJack booking failed: {msgs or ('HTTP ' + str(resp.status_code))}")
    return data


def booking_details(api_key: str, booking_id: str, base_url: str = TEST_BASE_URL, timeout: int = 30,
                    session: Optional[requests.Session] = None) -> Dict[str, Any]:
    s = session or requests.Session()
    resp = s.post(f"{base_url.rstrip('/')}/oms/v1/booking-details", json={"bookingId": booking_id}, timeout=timeout,
                  headers={"apikey": api_key.strip(), "Content-Type": "application/json", "User-Agent": "Flyvis-BookingEngine/1.0"})
    if resp.status_code >= 400:
        raise TripjackError(f"TripJack HTTP {resp.status_code}")
    return resp.json()


def _walk(value: Any, key: str, out: List[Any]) -> None:
    if isinstance(value, dict):
        for k, v in value.items():
            if k == key:
                out.append(v)
            _walk(v, key, out)
    elif isinstance(value, list):
        for v in value:
            _walk(v, key, out)


def parse_booking_status(details: Dict[str, Any]) -> Dict[str, Any]:
    """PNRs, ticket numbers, order status and amount from /oms/v1/booking-details (read defensively: the exact
    layout must still be confirmed with a test booking)."""
    pnrs, tickets, statuses, amounts = [], [], [], []
    _walk(details, "pnrDetails", pnrs)
    _walk(details, "ticketNumberDetails", tickets)
    _walk((details.get("order") or {}), "status", statuses)
    _walk((details.get("order") or {}), "amount", amounts)

    def flat(items):
        vals = []
        for it in items:
            if isinstance(it, dict):
                vals += [str(v).strip() for v in it.values() if str(v).strip()]
            elif isinstance(it, str) and it.strip():
                vals.append(it.strip())
        return list(dict.fromkeys(vals))

    return {"pnrs": flat(pnrs), "tickets": flat(tickets), "orderStatus": (statuses[0] if statuses else None),
            "amount": next((_num(a) for a in amounts if _num(a) is not None), None)}
