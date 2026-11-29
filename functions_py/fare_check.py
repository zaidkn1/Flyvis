"""Admin "Check current fare" on one booking (14 Nov 2026). Read-only: it never books, never changes the booking.

It asks for the exact flight and fare type the customer locked (booking.lockedFare), the same way the booking engine does,
and reuses what is already saved: the shared TripJack search saved in fare_cache is reused when younger than
FARE_CHECK_MAX_AGE_S (one hour, the booking engine's own limit), and a TripJack review is reused for REVIEW_MAX_AGE_S
(10 minutes). Only when nothing fresh is saved does it spend a TripJack search (and one review). The answer says how old
the price is. Prices here are TripJack's cost (before Flyvo's markup): this page is for the team, never shown to customers.
"""
from __future__ import annotations

import time
from typing import Any, Callable, Dict, Optional

import booking_engine as be
import fare_cache
import price_at_payment as pp
import tripjack

FARE_CHECK_MAX_AGE_S = 3600
COOLDOWN_S = 15     # the same booking can't be checked again within this many seconds (stops a double click)


def _num(v) -> Optional[float]:
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def check(b: Dict[str, Any], store, api_key: str, base_url: str, clock: Callable[[], float] = time.time, tj=tripjack,
          max_age_s: int = FARE_CHECK_MAX_AGE_S) -> Dict[str, Any]:
    """Returns {status: ok|gone|closed|unavailable|error, message, ...numbers}. Never raises for an expected problem."""
    locked = b.get("lockedFare") or {}
    if b.get("pnr") or str(b.get("status") or "").lower() == "booked" or b.get("ticketingStatus") == "Issued":
        return {"status": "closed", "message": "This booking already has a ticket, so there is no fare left to check."}
    if str(b.get("status") or "").lower() in ("cancelled", "canceled"):
        return {"status": "closed", "message": "This booking is cancelled."}
    if locked.get("source") != "tripjack" or not locked.get("fareKey") or not b.get("travelDate") or not b.get("origin") or not b.get("destination"):
        return {"status": "unavailable", "message": "This booking has no confirmed TripJack fare, so there is nothing to look up. Price it by hand."}
    party = be.party_size(b)            # travellers, for the number shown to the team
    pax = be.pax_of(b)                  # adults / children / infants, for the search and the price
    o, d, day = str(b["origin"]).upper(), str(b["destination"]).upper(), b["travelDate"]
    now = clock()

    def fetch():
        return tripjack.parse_offers(tj.search(api_key, o, d, day, pax, base_url=base_url), pax)

    try:
        res = fare_cache.get_fares(store, o, d, day, pax, fetch, reason="admin_check", max_age_s=max_age_s, clock=clock)
    except Exception as exc:
        return {"status": "error", "message": f"TripJack didn't answer ({str(exc)[:120]}). Try again in a minute."}
    if res.status != "ok":
        return {"status": "error", "message": res.message or "TripJack search isn't available right now. Try again in a minute."}
    searched_at = res.fetched_at or now
    flight = next((f for f in (res.flights or []) if f.get("key") == locked["fareKey"]), None)
    fare = be.choose_fare(flight, locked) if flight else None
    if not flight or not fare:
        return {"status": "gone", "searchedAt": searched_at, "fromSaved": res.source == "saved",
                "message": ("TripJack no longer lists this flight." if not flight else "No fare with the baggage the customer chose is left on this flight.")}

    out = {"status": "ok", "searchedAt": searched_at, "fromSaved": res.source == "saved", "fareName": fare.get("fareName"),
           "seatsLeft": fare.get("seatsLeft"), "baggage": ((fare.get("baggage") or {}).get("checkin") or {}).get("text"),
           "refundable": fare.get("refundable"), "party": party, **pax.counts(),
           "costTotal": _num(fare.get("total")), "costPerAdult": _num(fare.get("perAdult")),
           "costPerChild": _num(fare.get("perChild")), "costPerInfant": _num(fare.get("perInfant")), "confirmed": False, "checkedAt": searched_at}

    # one review gives TripJack's confirmed price; a recent one is reused
    price_id = fare.get("_priceId")
    if price_id:
        rid = fare_cache.review_id(o, d, day, pax, locked["fareKey"], fare.get("fareName"), ((fare.get("baggage") or {}).get("checkin") or {}).get("text"))
        saved = None
        try:
            saved = store.get_review(rid)
        except Exception:
            saved = None
        if saved and now - float(saved.get("checkedAt") or 0) <= fare_cache.REVIEW_MAX_AGE_S:
            data, at = saved.get("review"), float(saved["checkedAt"])
        else:
            data, at = None, None
            try:
                store.count_review(time.strftime("%Y-%m-%d", time.gmtime(now)))
                data = tripjack.parse_review(tj.review(api_key, price_id, base_url=base_url), pax)
                at = now
                if data.get("key") == locked["fareKey"]:
                    store.save_review(rid, {"review": data, "checkedAt": at})
            except Exception:
                data = None
        if data and data.get("key") == locked["fareKey"] and _num((data.get("fare") or {}).get("total")):
            out.update({"costTotal": _num(data["fare"]["total"]), "costPerAdult": _num(data["fare"].get("perAdult")),
                        "costPerChild": _num(data["fare"].get("perChild")), "costPerInfant": _num(data["fare"].get("perInfant")),
                        "confirmed": True, "checkedAt": at})

    # compare with the Price at payment (b is the booking merged with its team/money record; see main.checkBookingFare)
    pap = pp.read(b.get("priceAtPayment"))
    out.update({"costAtPayment": pap.cost_paise / 100 if pap else None, "markupTotal": pap.markup_paise / 100 if pap else None,
                "paid": pap.customer_price_paise / 100 if pap else None})
    now_paise = pp.to_paise(out["costTotal"])
    if pap and now_paise is not None:
        f = pp.figures(pap, now_paise)
        out["change"] = f["priceRisePaise"] / 100               # + = TripJack is now dearer than when the customer paid
        out["flyvoCoversIfBookedNow"] = f["flyvisCoveredPaise"] / 100
        out["flyvoResultIfBookedNow"] = f["flyvoResultPaise"] / 100
    return out
