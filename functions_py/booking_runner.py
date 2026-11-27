"""Step 5 runner: goes through paid bookings waiting to be booked, checks seats and prices with TripJack (one shared
search per route + date + party size), and books when `booking_engine.decide` says so.

Safety:
- Does nothing until Zaid switches it on: system_settings/booking_engine.enabled = true (admin page; admins only).
- Only bookings whose paymentVerified has a positive amountPaise (written only by the walletVerifyPayment Cloud
  Function, never by a browser) and a TripJack lockedFare.
- The first `approvalsRequired` bookings (default 20) wait for an admin's "Book now" click.
- Never absorbs a rise in TripJack's price since payment bigger than ₹`maxRiseRupees` (3,000) or `maxRisePercent` (15%)
  of the price at payment, whichever is smaller, and never books when the price at payment is unknown: those go to
  "needs attention". Checked before asking for approval and again on the reviewed price just before booking.
- Never repeats a TripJack book call after an error: the booking goes to "needs attention" for the team.
- Never books with placeholder names, or without passport details on international trips.

Booking document fields written here (flight_bookings/{id}):
  engine: {state, bookBy, nextCheckAt, looks, history[], decision{action,reasons,at}, advice (simple rule),
           modelAdvice (Challenger C: WAIT | BOOK_NOW | NO_SIGNAL, recorded only; priceSource google_airline (the locked flight's airline) first, then google (the route), else tripjack), pending{...},
           attention, approvedAt/approvedBy (written by the admin page), tripjackBookingId, bookedTotal, updatedAt,
           quote {ok, costTotal, markupTotal, priceTotal, quoteId} (from fare_quotes via lockedFare.quoteId, 8 Nov 2026),
           priceChange {change, rise, drop, margin} once booked}
  costAtPaymentPaise: TripJack's total when the customer paid (credits are worked out from it, not from the marked-up price)
  and, once the PNR is issued: status "Booked", pnr, ticketNumber, ticketingStatus "Issued", bookedFare, bookedAt, bookedBy,
  flyvisCovered (rise in TripJack's price that Flyvo paid; shown to the customer as what they saved).
States: watching | awaiting_approval | booking | awaiting_pnr | booked | needs_attention | manual
"""
from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Protocol, Tuple

import booking_engine as be
import fare_cache
import tripjack
import google_history
import wait_model

DEFAULT_SETTINGS = {"enabled": False, "decisionMode": "book_now", "approvalsRequired": 20, "engineBookedCount": 0,
                    "farOutWatch": True,   # more than 60 days out: watch weekly (booking_engine.far_out)
                    # biggest rise since payment the engine absorbs on its own: the smaller of these (booking_engine.over_rise_cap)
                    "maxRiseRupees": be.MAX_RISE_RUPEES, "maxRisePercent": be.MAX_RISE_PERCENT}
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
        waiting = list(self.bookings.waiting())
        # Always (even with the engine off): note TripJack's cost + markup at payment, so credits and "Flyvo covered" are right
        for i, (bid, b) in enumerate(waiting):
            if _payment_confirmed(b) and "quote" not in _engine(b) and (b.get("lockedFare") or {}).get("source") == "tripjack":
                waiting[i] = (bid, self._record_quote(bid, b))
        now = self.clock()
        if not settings.get("enabled"):
            # Switched off = no new bookings and no searches. Tickets already placed with TripJack still get their PNR.
            for bid, b in waiting:
                eng = _engine(b)
                if _payment_confirmed(b) and eng.get("state") == "awaiting_pnr":
                    self._poll_pnr(bid, b, eng)
            return {"ran": False, "reason": "Booking engine is switched off (system_settings/booking_engine.enabled)."}
        groups: Dict[Tuple[str, str, str, int], List[Tuple[str, Dict[str, Any]]]] = {}
        for bid, b in waiting:
            if not _payment_confirmed(b):
                continue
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
        dec = be.decide({**b, "engine": eng}, flights, now, settings.get("decisionMode", "book_now"), far_watch)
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

        # book. A rise since payment beyond the cap goes to the team before anyone is asked to approve it.
        too_high = be.over_rise_cap(eng.get("quote"), (dec.fare or {}).get("total"), settings)
        if too_high:
            return self._attention(bid, eng, too_high)
        needs_approval = int(settings.get("engineBookedCount") or 0) < int(settings.get("approvalsRequired") or 0)
        if needs_approval and not eng.get("approvedAt"):
            party = be.party_size(b)
            eng.update({"state": "awaiting_approval", "nextCheckAt": now + APPROVAL_RECHECK_S,
                        "pending": {"flightKey": b["lockedFare"]["fareKey"], "fareName": dec.fare.get("fareName"),
                                    "perTraveller": dec.fare.get("perAdult"), "total": dec.fare.get("total"), "party": party,
                                    "checkinKg": be._checkin_kg(dec.fare), "seats": dec.fare.get("seatsLeft"), "at": now}})
            self.log.append(f"{bid}: waiting for an admin to approve booking")
            return self._save(bid, eng)
        self._book(bid, b, eng, dec.fare, settings)

    def _record_quote(self, bid: str, b: Dict[str, Any]) -> Dict[str, Any]:
        """Copy the fare check's quote (TripJack cost, markup, price shown) onto the booking, after checking it belongs to it."""
        locked = b.get("lockedFare") or {}
        qid = locked.get("quoteId")
        eng = _engine(b)
        extra: Dict[str, Any] = {}
        q = None
        try:
            q = self.fares.get_quote(qid) if qid else None
        except Exception:
            q = None
        why = None
        if not qid:
            why = "no quote id on the booking (paid before 8 Nov 2026 or the fare check couldn't save it)"
        elif not q:
            why = "quote not found"
        elif q.get("key") != locked.get("fareKey"):
            why = "quote is for a different flight"
        elif int(q.get("adults") or 0) != be.party_size(b):
            why = "quote is for a different number of travellers"
        elif isinstance(locked.get("farePerTraveler"), (int, float)) and abs(float(q.get("pricePerAdult") or 0) - float(locked["farePerTraveler"])) > 1:
            why = "quote price differs from the price on the booking"
        if why:
            eng["quote"] = {"ok": False, "reason": why}
        else:
            eng["quote"] = {"ok": True, "quoteId": qid, "costTotal": q["costTotal"], "markupTotal": q.get("markupTotal") or 0,
                            "priceTotal": q["priceTotal"], "fareName": q.get("fareName")}
            extra["costAtPaymentPaise"] = int(round(float(q["costTotal"]) * 100))
        self._save(bid, eng, extra)
        return {**b, **extra, "engine": eng}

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

    def _book(self, bid: str, b: Dict[str, Any], eng: Dict[str, Any], fare: Dict[str, Any],
              settings: Optional[Dict[str, Any]] = None) -> None:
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
        too_high = be.over_rise_cap(eng.get("quote"), total, settings)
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
            change = be.price_change(eng.get("quote"), fare)
            if change is not None:     # measured against TripJack's price at payment (the markup is Flyvo's, not a saving)
                eng["priceChange"] = change
                covered = change["rise"]
            else:
                paid = float(b.get("fareSecured") or b.get("amount") or 0)
                covered = max(0.0, round(fare - paid, 2))
            # Same fields the admin page's "Mark as booked" writes (wallet credits are worked out from them).
            history = list(b.get("history") or []) + [{"at": _iso(now), "by": "Flyvo booking engine",
                       "text": f"Booked: PNR {st['pnrs'][0]}, paid airline ₹{fare:,.0f}" + (f", Flyvo covered ₹{covered:,.0f}" if covered else "")}]
            self._save(bid, eng, {"status": "Booked", "pnr": st["pnrs"][0], "ticketNumber": ", ".join(st["tickets"]),
                                  "ticketingStatus": "Issued", "bookedFare": fare, "bookedFarePaise": int(round(fare * 100)),
                                  "flyvisCovered": covered, "bookedAt": _iso(now), "bookedBy": "Flyvo booking engine",
                                  "statusDetail": "Ticket booked by Flyvo.", "history": history})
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
    def __init__(self, db: Any):
        from google.cloud import firestore  # type: ignore
        self._fs, self.db = firestore, db
        self.col = db.collection("flight_bookings")
        self.settings_ref = db.collection("system_settings").document("booking_engine")

    def settings(self):
        snap = self.settings_ref.get()
        return snap.to_dict() if snap.exists else {}

    def waiting(self):
        return [(d.id, d.to_dict()) for d in self.col.where("status", "==", "Awaiting booking").stream()]

    def update(self, booking_id, fields):
        self.col.document(booking_id).set(fields, merge=True)

    def get(self, booking_id):
        snap = self.col.document(booking_id).get()
        return snap.to_dict() if snap.exists else None

    def claim(self, booking_id, now):
        ref, fs = self.col.document(booking_id), self._fs

        @fs.transactional
        def tx_claim(tx):
            d = ref.get(transaction=tx).to_dict() or {}
            st = (d.get("engine") or {}).get("state")
            if st in ("booking", "awaiting_pnr", "booked") or d.get("status") != "Awaiting booking":
                return False
            tx.set(ref, {"engine": {"state": "booking", "claimedAt": now}}, merge=True)
            return True

        return tx_claim(self.db.transaction())

    def count_engine_booking(self):
        self.settings_ref.set({"engineBookedCount": self._fs.Increment(1)}, merge=True)


class MemoryBookings:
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
        if st in ("booking", "awaiting_pnr", "booked"):
            return False
        self.docs[booking_id]["engine"] = {**(self.docs[booking_id].get("engine") or {}), "state": "booking"}
        return True

    def count_engine_booking(self):
        self.cfg["engineBookedCount"] = int(self.cfg.get("engineBookedCount") or 0) + 1
