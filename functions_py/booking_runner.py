"""Step 5 runner: goes through paid bookings waiting to be booked, checks seats and prices with TripJack (one shared
search per route + date + party size), and books when `booking_engine.decide` says so.

Safety:
- Does nothing until Zaid switches it on: system_settings/booking_engine.enabled = true (admin page; admins only).
- Only bookings whose paymentVerified has a positive amountPaise (written only by the walletVerifyPayment Cloud
  Function, never by a browser) and a TripJack lockedFare.
- The first `approvalsRequired` bookings (default 20) wait for an admin's "Book now" click.
- Never books when the Price at payment is unknown, and never absorbs a Price rise bigger than ₹`maxRiseRupees` (3,000) or
  `maxRisePercent` (15%) of the Price at payment, whichever is smaller (price_at_payment.py): those go to "needs attention".
  booking_engine.decide checks both; the runner re-checks the cap on TripJack's reviewed price just before booking.
- Never repeats a TripJack book call after an error: the booking goes to "needs attention" for the team.
- Never books with placeholder names, or without passport details on international trips.

Where things are kept (customers can read their own booking, so nothing that reveals the Markup or TripJack's price
goes on it; see `split_fields`):
  flight_bookings/{id}             customer-safe: status, pnr, ticketNumber, ticketingStatus, customerSavingPaise, bookedAt,
                                   bookedBy, statusDetail, history (no prices)
  flight_bookings/{id}/team/engine the engine's working record: state, bookBy, nextCheckAt, looks, history[], decision,
                                   advice, modelAdvice, pending{... ifBookedNow}, attention, approvedAt/approvedBy and paused
                                   (written by the admin page), tripjackBookingId, bookedTotal, updatedAt
  flight_bookings/{id}/team/money  priceAtPayment (written by walletVerifyPayment) and, once booked, bookedFarePaise,
                                   priceRisePaise, flyvisCoveredPaise, flyvoResultPaise (credits use these)
States: watching | awaiting_approval | booking | awaiting_pnr | booked | needs_attention | manual
"""
from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Protocol, Tuple

import booking_engine as be
import fare_cache
import price_at_payment as pp
import tripjack
import google_history
import wait_model

DEFAULT_SETTINGS = {"enabled": False, "decisionMode": "book_now", "approvalsRequired": 20, "engineBookedCount": 0,
                    "farOutWatch": True}   # more than 60 days out: watch weekly (booking_engine.far_out)
# maxRiseRupees / maxRisePercent (the Price rise cap) default in price_at_payment.rise_limit_paise.
APPROVAL_RECHECK_S = 2 * 3600
PNR_POLL_S = 10 * 60
SEARCH_MAX_AGE_S = 3600


class BookingStore(Protocol):
    def settings(self) -> Dict[str, Any]: ...
    def waiting(self) -> List[Tuple[str, Dict[str, Any]]]: ...
    def update(self, booking_id: str, fields: Dict[str, Any]) -> None: ...
    def get(self, booking_id: str) -> Optional[Dict[str, Any]]: ...
    def claim(self, booking_id: str, now: float) -> bool: ...
    def count_engine_booking(self) -> None: ...


def _engine(b: Dict[str, Any]) -> Dict[str, Any]:
    return dict(b.get("engine") or {})


def _payment_confirmed(b: Dict[str, Any]) -> bool:
    """True once an admin confirmed the payment with walletVerifyPayment (functions/wallet-functions.js), which writes
    paymentVerified = {amountPaise, reference, by, at}. Browsers can't write this field (firestore.rules).
    Same test as the credits code (functions/wallet.js, creditFor) and the admin page."""
    pv = b.get("paymentVerified")
    amt = pv.get("amountPaise") if isinstance(pv, dict) else None
    return isinstance(amt, int) and not isinstance(amt, bool) and amt > 0


MONEY_KEYS = ("priceAtPayment", "bookedFarePaise", "priceRisePaise", "flyvisCoveredPaise", "flyvoResultPaise")


def split_fields(fields: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]:
    """A write to a booking, split into (customer-safe booking fields, team/engine, team/money)."""
    engine = dict(fields.get("engine") or {})
    money = {k: v for k, v in fields.items() if k in MONEY_KEYS}
    public = {k: v for k, v in fields.items() if k != "engine" and k not in MONEY_KEYS}
    return public, engine, money


def _iso(now: float) -> str:
    return datetime.fromtimestamp(now, timezone.utc).isoformat()


class Runner:
    def __init__(self, bookings: BookingStore, fares: Any, api_key: str, base_url: str,
                 clock: Callable[[], float] = time.time, tj=tripjack, google: Any = None):
        self.bookings, self.fares, self.key, self.base, self.clock, self.tj = bookings, fares, api_key, base_url, clock, tj
        self.google = google   # Google fare history uploaded from the Mac (google_history.py): the wait model's fallback
        self.log: List[str] = []

    # -- helpers -----------------------------------------------------------------------------------------------
    def _save(self, bid: str, engine: Dict[str, Any], extra: Optional[Dict[str, Any]] = None) -> None:
        engine["updatedAt"] = self.clock()
        self.bookings.update(bid, {"engine": engine, **(extra or {})})

    def _attention(self, bid: str, engine: Dict[str, Any], text: str) -> None:
        engine.update({"state": "needs_attention", "attention": text, "nextCheckAt": None})
        self._save(bid, engine)
        self.log.append(f"{bid}: needs attention: {text}")

    def _search(self, o: str, d: str, day: str, party: int, max_age: int = SEARCH_MAX_AGE_S):
        def fetch():
            return tripjack.parse_offers(self.tj.search(self.key, o, d, day, party, base_url=self.base), party)
        return fare_cache.get_fares(self.fares, o, d, day, party, fetch, reason="seat_check", max_age_s=max_age, clock=self.clock)

    # -- main --------------------------------------------------------------------------------------------------
    def run(self) -> Dict[str, Any]:
        settings = {**DEFAULT_SETTINGS, **(self.bookings.settings() or {})}
        # The engine never touches a booking until an admin has confirmed its payment.
        waiting = [(bid, b) for bid, b in self.bookings.waiting() if _payment_confirmed(b)]
        now = self.clock()
        if not settings.get("enabled"):
            # Switched off = no new bookings and no searches. Tickets already placed with TripJack still get their PNR.
            for bid, b in waiting:
                eng = _engine(b)
                if eng.get("state") == "awaiting_pnr":
                    self._poll_pnr(bid, b, eng)
            return {"ran": False, "reason": "Booking engine is switched off (system_settings/booking_engine.enabled)."}
        groups: Dict[Tuple[str, str, str, int], List[Tuple[str, Dict[str, Any]]]] = {}
        for bid, b in waiting:
            locked = b.get("lockedFare") or {}
            eng = _engine(b)
            state = eng.get("state")
            if locked.get("source") != "tripjack" or not locked.get("fareKey") or not b.get("travelDate"):
                if state != "manual":
                    eng.update({"state": "manual", "attention": "No confirmed TripJack fare on this booking: book it by hand."})
                    self._save(bid, eng)
                continue
            if state in ("booked", "booking", "needs_attention", "manual"):
                continue
            if state == "awaiting_pnr":
                self._poll_pnr(bid, b, eng)
                continue
            if eng.get("paused"):   # an admin stopped the engine for this booking: no searches, no booking, until resumed
                self.log.append(f"{bid}: paused by {eng.get('pausedBy') or 'an admin'}; book by "
                                f"{eng.get('bookBy') or be.book_by(b['travelDate'], be.book_by_days(b))} at the latest, or resume it")
                continue
            if not state:
                eng.update({"state": "watching", "bookBy": be.book_by(b["travelDate"], be.book_by_days(b)), "looks": 0, "nextCheckAt": now})
            approved = state == "awaiting_approval" and eng.get("approvedAt")
            if not approved and float(eng.get("nextCheckAt") or 0) > now:
                continue
            b = {**b, "engine": eng}
            key = (b["origin"], b["destination"], b["travelDate"], be.party_size(b))
            groups.setdefault(key, []).append((bid, b))

        for (o, d, day, party), items in groups.items():
            res = self._search(o, d, day, party)
            if res.status != "ok":
                for bid, b in items:
                    eng = _engine(b)
                    eng["nextCheckAt"] = now + 1800
                    eng["decision"] = {"action": "wait", "reasons": [f"TripJack search unavailable ({res.status}); retrying in 30 minutes"], "at": now}
                    self._save(bid, eng)
                continue
            share = (1.0 / len(items)) if res.source == "fresh" else 0.0
            for bid, b in items:
                self._handle(bid, b, res.flights, share, settings)
        return {"ran": True, "groups": len(groups), "log": self.log}

    def _handle(self, bid: str, b: Dict[str, Any], flights: List[Dict[str, Any]], share: float, settings: Dict[str, Any]) -> None:
        now = self.clock()
        eng = _engine(b)
        far_watch = settings.get("farOutWatch", True) is not False
        if be.far_out(be.lead_days(b["travelDate"], now), far_watch):   # far-out weekly checks don't use the search budget
            eng["farLooks"] = round(float(eng.get("farLooks") or 0) + share, 3)
        else:
            eng["looks"] = round(float(eng.get("looks") or 0) + share, 3)
        dec = be.decide({**b, "engine": eng}, flights, now, settings.get("decisionMode", "book_now"), far_watch, settings)
        eng["history"] = be.append_history(eng, dec.observation, "; ".join(dec.reasons))
        # Challenger C advice: recorded on every check to build evidence; it never changes what the engine does.
        model = self._model_advice(b, now)
        eng["modelAdvice"] = {**model, "at": now}
        eng["history"][-1].update({"model": model.get("signal"), "modelGain": model.get("gainShare")})
        eng["decision"] = {"action": dec.action, "reasons": dec.reasons, "at": now}
        if dec.advice:
            eng["advice"] = dec.advice
        if dec.action == "attention":
            return self._attention(bid, eng, " ".join(dec.reasons))
        if dec.action == "wait":
            eng.update({"state": "watching", "nextCheckAt": dec.next_check_at})
            return self._save(bid, eng)

        # book (decide has already checked the Price at payment and the Price rise cap)
        needs_approval = int(settings.get("engineBookedCount") or 0) < int(settings.get("approvalsRequired") or 0)
        if needs_approval and not eng.get("approvedAt"):
            party = be.party_size(b)
            eng.update({"state": "awaiting_approval", "nextCheckAt": now + APPROVAL_RECHECK_S,
                        "pending": {"flightKey": b["lockedFare"]["fareKey"], "fareName": dec.fare.get("fareName"),
                                    "perTraveller": dec.fare.get("perAdult"), "total": dec.fare.get("total"), "party": party,
                                    "checkinKg": be._checkin_kg(dec.fare), "seats": dec.fare.get("seatsLeft"), "at": now,
                                    # for the admin's approval box: Price rise, Flyvo covered and Flyvo's result if booked now
                                    "ifBookedNow": pp.figures(pp.read(b.get("priceAtPayment")), pp.to_paise(dec.fare.get("total")))}})
            self.log.append(f"{bid}: waiting for an admin to approve booking")
            return self._save(bid, eng)
        self._book(bid, b, eng, dec.fare, settings)

    def _model_advice(self, b: Dict[str, Any], now: float) -> Dict[str, Any]:
        try:
            o, d, day, today = b["origin"], b["destination"], b["travelDate"], be.today_ist(now)
            # Order (Zaid, 11 and 15 Nov 2026): the customer's airline's Google series first (a flight follows its own
            # airline's cheapest fare much better than the route's), then the whole route's Google series (what the model
            # was trained on), then our own TripJack prices until Google's are there (Mac off, new booking).
            # Any step with no signal, or an error, falls through to the next; the last one is NO_SIGNAL = book now.
            reasons: Dict[str, Any] = {}
            airline = google_history.airline_of((b.get("lockedFare") or {}).get("flightNumbers")) if isinstance(b.get("lockedFare"), dict) else None
            if self.google is not None:
                if airline:
                    try:
                        a = wait_model.advise(google_history.airline_lows(self.google, o, d, day, airline), o, d, day, today)
                        if a["signal"] != "NO_SIGNAL":
                            return {**a, "priceSource": "google_airline", "airline": airline}
                        reasons["airlineReason"] = a.get("reason")
                    except Exception as exc:
                        reasons["airlineError"] = type(exc).__name__
                try:
                    g = wait_model.advise(google_history.model_lows(self.google, o, d, day), o, d, day, today)
                    if g["signal"] != "NO_SIGNAL":
                        return {**g, "priceSource": "google", **reasons}
                    reasons["googleReason"] = g.get("reason")
                except Exception as exc:
                    reasons["googleError"] = type(exc).__name__
            lows = self.fares.daily_lows(fare_cache.history_id(o, d, day))
            advice = {**wait_model.advise(lows, o, d, day, today), "priceSource": "tripjack"}
            if advice["signal"] == "NO_SIGNAL":
                advice.update({k: v for k, v in reasons.items() if v})
            else:
                advice.update({k: v for k, v in reasons.items() if k.endswith("Error")})
            return advice
        except Exception as exc:
            return {"model": "challenger_c", "signal": "NO_SIGNAL", "reason": f"Advice unavailable ({type(exc).__name__})"}

    def _book(self, bid: str, b: Dict[str, Any], eng: Dict[str, Any], fare: Dict[str, Any], settings: Dict[str, Any]) -> None:
        now = self.clock()
        international = str(b.get("airType") or "").lower() != "domestic"
        travellers, problems = be.travellers_for_tripjack(b, international)
        delivery, p2 = be.delivery_info(b)
        problems += p2
        if problems:
            return self._attention(bid, eng, "Can't book yet: " + "; ".join(problems) + ". Get the details from the customer, then set the booking back to watching.")
        # An admin may have stopped the engine (all bookings, or this one) while this run was busy: look again, now.
        if self._stopped(bid, b):
            self.log.append(f"{bid}: stopped by an admin just before booking; not booked")
            return
        if not self.bookings.claim(bid, now):
            return
        eng["state"] = "booking"
        party = be.party_size(b)
        reviewed = self._review(fare)
        if reviewed is None:   # price ID too old: one fresh search, same flight and baggage
            res = self._search(b["origin"], b["destination"], b["travelDate"], party, max_age=0)
            flight = next((f for f in (res.flights or []) if f.get("key") == b["lockedFare"]["fareKey"]), None) if res.status == "ok" else None
            fare2 = be.choose_fare(flight, b["lockedFare"]) if flight else None
            reviewed = self._review(fare2) if fare2 else None
            if reviewed is None:
                return self._attention(bid, eng, "The fare couldn't be confirmed with TripJack just before booking (flight or fare may be gone). "
                                                 "Offer the customer the closest flight at no extra cost or a full refund.")
        if reviewed.get("key") != b["lockedFare"]["fareKey"]:
            return self._attention(bid, eng, f"TripJack returned a different flight ({reviewed.get('key')}); not booked.")
        total = (reviewed.get("fare") or {}).get("total")
        # The reviewed price is what TripJack will charge: check the cap again on it (it can differ from the search price).
        too_high = pp.cap_reason(pp.read(b.get("priceAtPayment")), total, settings)
        if too_high:
            return self._attention(bid, eng, too_high)
        # Last look, immediately before the money moves: the fare review above takes a few seconds.
        if self._stopped(bid, b):
            eng.update({"state": "watching", "nextCheckAt": self.clock() + 900})
            self._save(bid, eng)
            self.log.append(f"{bid}: stopped by an admin just before booking; not booked")
            return
        try:
            reply = self.tj.book(self.key, reviewed["_bookingId"], travellers, delivery, total, base_url=self.base)
        except Exception as exc:
            return self._attention(bid, eng, f"TripJack booking call failed ({str(exc)[:160]}). It may still have gone through: "
                                             f"check TripJack booking {reviewed.get('_bookingId')} in the portal before trying again.")
        eng.update({"state": "awaiting_pnr", "tripjackBookingId": reply.get("bookingId") or reviewed["_bookingId"],
                    "bookedTotal": total, "bookedFareName": (reviewed.get("fare") or {}).get("fareName"),
                    "bookedAtTs": now, "nextCheckAt": now + PNR_POLL_S, "attention": None})
        self._save(bid, eng)
        self.bookings.count_engine_booking()
        self.log.append(f"{bid}: booked with TripJack ({eng['tripjackBookingId']}), waiting for the PNR")

    def _stopped(self, bid: str, b: Dict[str, Any]) -> bool:
        """True when an admin has switched the whole engine off or paused this booking since the run began (fresh read)."""
        settings = {**DEFAULT_SETTINGS, **(self.bookings.settings() or {})}
        fresh = self.bookings.get(bid) or b
        return (not settings.get("enabled")) or bool(_engine(fresh).get("paused"))

    def _review(self, fare: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if not fare or not fare.get("_priceId"):
            return None
        try:
            return tripjack.parse_review(self.tj.review(self.key, fare["_priceId"], base_url=self.base))
        except Exception:
            return None

    def _poll_pnr(self, bid: str, b: Dict[str, Any], eng: Dict[str, Any]) -> None:
        now = self.clock()
        if float(eng.get("nextCheckAt") or 0) > now:
            return
        try:
            st = tripjack.parse_booking_status(self.tj.booking_details(self.key, eng["tripjackBookingId"], base_url=self.base))
        except Exception:
            eng["nextCheckAt"] = now + PNR_POLL_S
            return self._save(bid, eng)
        status = str(st.get("orderStatus") or "").upper()
        # Booked only when TripJack says the order succeeded (a PNR can exist before the ticket is issued).
        if st["pnrs"] and status == "SUCCESS":
            eng.update({"state": "booked", "nextCheckAt": None})
            fare = float(st.get("amount") or eng.get("bookedTotal") or 0)
            booked_paise = pp.to_paise(fare)
            pap = pp.read(b.get("priceAtPayment"))   # always known here: decide() never books without it
            money = {"bookedFarePaise": booked_paise, **(pp.figures(pap, booked_paise) if pap else {})}
            # Customer-safe history line (customers read their booking): no prices. The money goes to team/money.
            history = list(b.get("history") or []) + [{"at": _iso(now), "by": "Flyvo booking engine",
                                                        "text": f"Booked: PNR {st['pnrs'][0]}"}]
            public = {"status": "Booked", "pnr": st["pnrs"][0], "ticketNumber": ", ".join(st["tickets"]),
                      "ticketingStatus": "Issued", "bookedAt": _iso(now), "bookedBy": "Flyvo booking engine",
                      "statusDetail": "Ticket booked by Flyvo.", "history": history}
            if "customerSavingPaise" in money:
                public["customerSavingPaise"] = money.pop("customerSavingPaise")
            # Same fields functions/wallet-functions.js markBooked writes when the team books by hand.
            self._save(bid, eng, {**public, **money})
            self.log.append(f"{bid}: PNR {st['pnrs'][0]}")
        elif status in ("FAILED", "CANCELLED", "ABORTED"):
            self._attention(bid, eng, f"TripJack reports the booking as {status}. Check the portal.")
        elif now - float(eng.get("bookedAtTs") or now) > 6 * 3600:
            self._attention(bid, eng, "No PNR 6 hours after booking. Check TripJack.")
        else:
            eng["nextCheckAt"] = now + PNR_POLL_S
            self._save(bid, eng)


# ---------------------------------------------------------------------------
# Firestore
# ---------------------------------------------------------------------------
class FirestoreBookings:
    """Bookings in Firestore. Each booking is three documents (see the module docstring): the customer-safe booking,
    team/engine and team/money. Reads merge them into one dict ({**booking, "engine": team/engine, **team/money}) and
    writes are split back with split_fields, all three in one batch."""

    def __init__(self, db: Any):
        from google.cloud import firestore  # type: ignore
        self._fs, self.db = firestore, db
        self.col = db.collection("flight_bookings")
        self.settings_ref = db.collection("system_settings").document("booking_engine")

    def _refs(self, booking_id):
        ref = self.col.document(booking_id)
        return ref, ref.collection("team").document("engine"), ref.collection("team").document("money")

    def _merged(self, booking: Dict[str, Any], engine_snap, money_snap) -> Dict[str, Any]:
        engine = engine_snap.to_dict() if engine_snap is not None and engine_snap.exists else {}
        money = money_snap.to_dict() if money_snap is not None and money_snap.exists else {}
        return {**booking, "engine": engine or {}, **{k: v for k, v in (money or {}).items() if k in MONEY_KEYS}}

    def settings(self):
        snap = self.settings_ref.get()
        return snap.to_dict() if snap.exists else {}

    def waiting(self):
        out = []
        for d in self.col.where("status", "==", "Awaiting booking").stream():
            _, eref, mref = self._refs(d.id)
            snaps = {s.reference.path: s for s in self.db.get_all([eref, mref])}
            out.append((d.id, self._merged(d.to_dict() or {}, snaps.get(eref.path), snaps.get(mref.path))))
        return out

    def update(self, booking_id, fields):
        public, engine, money = split_fields(fields)
        ref, eref, mref = self._refs(booking_id)
        batch = self.db.batch()
        if public:
            batch.set(ref, public, merge=True)
        if engine:
            batch.set(eref, engine, merge=True)
        if money:
            batch.set(mref, money, merge=True)
        batch.commit()

    def get(self, booking_id):
        ref, eref, mref = self._refs(booking_id)
        snap = ref.get()
        return self._merged(snap.to_dict() or {}, eref.get(), mref.get()) if snap.exists else None

    def claim(self, booking_id, now):
        ref, eref, _ = self._refs(booking_id)
        fs = self._fs

        @fs.transactional
        def tx_claim(tx):
            d = ref.get(transaction=tx).to_dict() or {}
            e = eref.get(transaction=tx)
            st = (e.to_dict() or {}).get("state") if e.exists else None
            if st in ("booking", "awaiting_pnr", "booked") or d.get("status") != "Awaiting booking":
                return False
            tx.set(eref, {"state": "booking", "claimedAt": now}, merge=True)
            return True

        return tx_claim(self.db.transaction())

    def count_engine_booking(self):
        self.settings_ref.set({"engineBookedCount": self._fs.Increment(1)}, merge=True)


class MemoryBookings:
    """Test stand-in: keeps each booking as the merged dict FirestoreBookings returns (split_fields is tested on its own)."""
    def __init__(self, bookings: Dict[str, Dict[str, Any]], settings: Optional[Dict[str, Any]] = None):
        self.docs, self.cfg = bookings, dict(settings or {})

    def settings(self):
        return dict(self.cfg)

    def waiting(self):
        return [(k, dict(v)) for k, v in self.docs.items() if v.get("status") == "Awaiting booking"]

    def update(self, booking_id, fields):
        self.docs[booking_id] = {**self.docs[booking_id], **fields}

    def get(self, booking_id):
        d = self.docs.get(booking_id)
        return dict(d) if d else None

    def claim(self, booking_id, now):
        st = (self.docs[booking_id].get("engine") or {}).get("state")
        if st in ("booking", "awaiting_pnr", "booked") or self.docs[booking_id].get("status") != "Awaiting booking":
            return False
        self.docs[booking_id]["engine"] = {**(self.docs[booking_id].get("engine") or {}), "state": "booking"}
        return True

    def count_engine_booking(self):
        self.cfg["engineBookedCount"] = int(self.cfg.get("engineBookedCount") or 0) + 1
