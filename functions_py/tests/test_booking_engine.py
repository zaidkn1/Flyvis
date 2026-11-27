"""Step 5 booking engine, using TripJack's real replies (COK->DXB 6 Dec 2026, test server)."""
import copy, json, os, sys
from datetime import datetime, timezone, timedelta
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import booking_engine as be
import booking_runner as br
import fare_cache, tripjack

HERE = os.path.dirname(os.path.abspath(__file__))
SEARCH = json.load(open(os.path.join(HERE, "sample_search_real.json")))
REVIEW = json.load(open(os.path.join(HERE, "sample_review.json")))
KEY = "IX435@2026-12-06T05:55"
IST = timezone(timedelta(hours=5, minutes=30))


def ts(day, hour=10):
    return datetime.fromisoformat(f"{day}T{hour:02d}:00:00").replace(tzinfo=IST).timestamp()


def booking(**kw):
    # paymentVerified as walletVerifyPayment (functions/wallet-functions.js) writes it when an admin confirms the payment
    b = {"status": "Awaiting booking", "paymentVerified": {"amountPaise": 1346950, "reference": "pay_test", "by": "admin@flyvo.co"},
         "origin": "COK", "destination": "DXB", "travelDate": "2026-12-06",
         "airType": "International", "paxCount": 1, "email": "anu@example.com", "phone": "+91 98470 12345", "fareSecured": 12970,
         "nationality": "India (IND)",
         "passengerList": [{"type": "ADULT", "title": "Ms", "firstName": "Anu", "lastName": "Joseph", "passportNumber": "Z1234567",
                            "passportExpiry": "2031-04-30", "nationality": "India (IND)", "dob": "1994-02-11"}],
         "lockedFare": {"source": "tripjack", "fareKey": KEY, "fareName": "NDC_Xpress Value", "checkinKg": 60, "farePerTraveler": 13469.5},
         "bookingPlan": {"mode": "watch"},
         # TripJack's cost + Flyvo's markup when the customer paid (normally copied from fare_quotes by the runner)
         "engine": {"quote": {"ok": True, "costTotal": 12969.5, "markupTotal": 500, "priceTotal": 13469.5}}}
    b.update(kw)
    return b


class FakeTJ:
    def __init__(self, search=SEARCH, book_error=None):
        self.search_reply, self.book_error = search, book_error
        self.searches = self.reviews = self.books = self.details = 0

    def search(self, key, o, d, day, adults=1, base_url=None):
        self.searches += 1
        return self.search_reply

    def review(self, key, price_id, base_url=None):
        self.reviews += 1
        return REVIEW

    def book(self, key, booking_id, travellers, delivery, amount, base_url=None):
        self.books += 1
        self.last_book = (booking_id, travellers, delivery, amount)
        if self.book_error:
            raise tripjack.TripjackError(self.book_error)
        return {"bookingId": "TJS100000000001", "status": {"success": True}}

    def booking_details(self, key, booking_id, base_url=None):
        self.details += 1
        return {"order": {"bookingId": booking_id, "status": "SUCCESS", "amount": 12969.5},
                "itemInfos": {"AIR": {"travellerInfos": [{"pnrDetails": {"COK-DXB": "QX7P2L"}, "ticketNumberDetails": {"COK-DXB": "2282401234567"}}]}}}


def runner(docs, settings, now, tj):
    clock = {"t": now}
    r = br.Runner(br.MemoryBookings(docs, settings), fare_cache.MemoryStore(), "key", "base", clock=lambda: clock["t"], tj=tj)
    return r, clock


ON = {"enabled": True, "approvalsRequired": 20, "engineBookedCount": 0}


def test_off_by_default():
    r, _ = runner({"b1": booking()}, {}, ts("2026-10-10"), FakeTJ())
    assert r.run()["ran"] is False


def test_unverified_payment_is_ignored():
    tj = FakeTJ()
    docs = {"b1": booking(paymentVerified=False)}
    del docs["b1"]["engine"]
    r, _ = runner(docs, ON, ts("2026-10-10"), tj)
    r.run()
    assert tj.searches == 0 and "engine" not in docs["b1"]


def test_only_a_confirmed_payment_record_counts():
    # Only walletVerifyPayment's record {amountPaise > 0, ...} means paid. Plain True (which nothing can write) and
    # half-filled records are ignored: no search, no engine state.
    for pv in (True, {}, {"amountPaise": 0}, {"amountPaise": -100}, {"amountPaise": "1000"}, {"amountPaise": True}, None):
        tj = FakeTJ()
        docs = {"b1": booking(paymentVerified=pv)}
        del docs["b1"]["engine"]
        r, _ = runner(docs, ON, ts("2026-10-10"), tj)
        r.run()
        assert tj.searches == 0 and "engine" not in docs["b1"], pv


def test_confirmed_payment_records_cost_at_payment_even_when_off():
    # The link to Flyvo Credits: once the payment is confirmed, the runner copies TripJack's cost at payment onto the booking.
    docs = {"b1": booking(lockedFare={**booking()["lockedFare"], "quoteId": "q1"})}
    del docs["b1"]["engine"]
    r, _ = runner(docs, {}, ts("2026-10-10"), FakeTJ())
    r.fares.save_quote("q1", {"key": KEY, "adults": 1, "pricePerAdult": 13469.5, "costTotal": 12969.5,
                              "markupTotal": 500, "priceTotal": 13469.5, "fareName": "NDC_Xpress Value"})
    assert r.run()["ran"] is False
    assert docs["b1"]["costAtPaymentPaise"] == 1296950 and docs["b1"]["engine"]["quote"]["ok"] is True


def test_approval_then_book_then_pnr():
    tj = FakeTJ()
    docs = {"b1": booking()}
    settings = dict(ON)
    r, clock = runner(docs, settings, ts("2026-10-10"), tj)
    r.run()
    eng = docs["b1"]["engine"]
    assert eng["state"] == "awaiting_approval" and eng["pending"]["fareName"] == "NDC_Xpress Value" and tj.books == 0
    # nothing happens until approved
    clock["t"] += 600; r.run()
    assert tj.books == 0
    docs["b1"]["engine"] = {**docs["b1"]["engine"], "approvedAt": clock["t"], "approvedBy": "zaid@flyvo"}
    r.run()
    eng = docs["b1"]["engine"]
    assert tj.books == 1 and eng["state"] == "awaiting_pnr" and eng["tripjackBookingId"] == "TJS100000000001"
    booking_id, travellers, delivery, amount = tj.last_book
    assert travellers == [{"ti": "Ms", "pt": "ADULT", "fN": "Anu", "lN": "Joseph", "dob": "1994-02-11", "pNum": "Z1234567", "eD": "2031-04-30", "pNat": "IN"}]
    assert delivery == {"emails": ["anu@example.com"], "contacts": ["+919847012345"]} and amount == 12969.5
    clock["t"] += br.PNR_POLL_S + 1; r.run()
    d = docs["b1"]
    assert d["status"] == "Booked" and d["pnr"] == "QX7P2L" and d["ticketNumber"] == "2282401234567" and d["bookedFare"] == 12969.5
    assert d["engine"]["state"] == "booked" and r.bookings.cfg["engineBookedCount"] == 1
    assert d["bookedFarePaise"] == 1296950 and d["flyvisCovered"] == 0 and "PNR QX7P2L" in d["history"][-1]["text"]


def test_after_approvals_it_books_on_its_own():
    tj = FakeTJ()
    docs = {"b1": booking()}
    r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    assert tj.books == 1 and docs["b1"]["engine"]["state"] == "awaiting_pnr"


# ---------- price-rise cap: ₹3,000 or 15% of TripJack's price at payment, whichever is smaller ----------
def quote(cost):
    return {"quote": {"ok": True, "costTotal": cost, "markupTotal": 500, "priceTotal": cost + 500}}


def test_rise_limit_is_the_smaller_of_rupees_and_percent():
    assert be.rise_limit(12000) == 1800               # 15% is smaller
    assert be.rise_limit(50000) == 3000               # ₹3,000 is smaller
    assert be.rise_limit(50000, {"maxRiseRupees": 5000, "maxRisePercent": 25}) == 5000
    assert be.rise_limit(10000, {"maxRiseRupees": 0}) == 0   # 0 = never absorb a rise
    for bad in ({"maxRiseRupees": -1}, {"maxRiseRupees": "3000"}, {"maxRiseRupees": True}, {"maxRisePercent": 150}, {"maxRisePercent": None}):
        assert be.rise_limit(50000, bad) == 3000, bad   # invalid settings fall back to the defaults


def test_over_rise_cap_fails_closed():
    q = quote(10000)["quote"]
    assert be.over_rise_cap(q, 11500) is None                          # rise of exactly the limit (15% = ₹1,500) is absorbed
    assert be.over_rise_cap(q, 9000) is None                           # a drop is fine
    assert "more than the ₹1,500" in be.over_rise_cap(q, 11501)
    assert "unknown" in be.over_rise_cap({"ok": False, "reason": "quote not found"}, 11000)
    assert "unknown" in be.over_rise_cap(None, 11000)
    assert "unknown" in be.over_rise_cap(q, None)


def test_rise_over_the_cap_goes_to_the_team_not_to_approval():
    tj = FakeTJ()
    docs = {"b1": booking(engine=quote(10000))}      # TripJack now 12,969.50: up 2,969.50, limit 1,500
    r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    eng = docs["b1"]["engine"]
    assert tj.books == 0 and eng["state"] == "needs_attention" and "since payment" in eng["attention"] and "pending" not in eng


def test_a_higher_admin_limit_lets_the_engine_absorb_the_rise():
    tj = FakeTJ()
    docs = {"b1": booking(engine=quote(10000))}
    r, _ = runner(docs, {**ON, "engineBookedCount": 20, "maxRisePercent": 50}, ts("2026-10-10"), tj)   # limit ₹3,000
    r.run()
    assert tj.books == 1 and docs["b1"]["engine"]["state"] == "awaiting_pnr"


def test_unknown_price_at_payment_is_never_booked_by_the_engine():
    tj = FakeTJ()
    docs = {"b1": booking(engine={"quote": {"ok": False, "reason": "quote not found"}})}
    r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    assert tj.books == 0 and docs["b1"]["engine"]["state"] == "needs_attention"


def test_cap_is_checked_again_on_the_reviewed_price(monkeypatch):
    # The search price is within the cap, but TripJack's review (what it will actually charge) is ₹2,500 higher.
    real = tripjack.parse_review
    def dearer(reply):
        out = real(reply)
        return {**out, "fare": {**out["fare"], "total": out["fare"]["total"] + 2500}}
    monkeypatch.setattr(tripjack, "parse_review", dearer)
    tj = FakeTJ()
    docs = {"b1": booking()}
    r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    eng = docs["b1"]["engine"]
    assert tj.reviews == 1 and tj.books == 0 and eng["state"] == "needs_attention" and "₹2,500" in eng["attention"]


def flights_with(seats_fn=None, drop_key=False):
    s = copy.deepcopy(SEARCH)
    if drop_key:
        s["searchResult"]["tripInfos"]["ONWARD"] = [t for t in s["searchResult"]["tripInfos"]["ONWARD"] if t["sI"][0]["fD"]["fN"] != "435"]
    if seats_fn:
        for t in s["searchResult"]["tripInfos"]["ONWARD"]:
            if t["sI"][0]["fD"]["fN"] == "435":
                for p in t["totalPriceList"]:
                    p["fd"]["ADULT"]["sR"] = seats_fn(p)
    return tripjack.parse_offers(s)


def test_rule_mode_waits_far_out_and_books_at_14_days():
    flights = flights_with(lambda p: 9)
    b = booking()
    d = be.decide(b, flights, ts("2026-10-10"), mode="rule")
    assert d.action == "wait" and d.next_check_at == ts("2026-10-10") + be.CHECK_EVERY_FAR_S
    d = be.decide(b, flights, ts("2026-11-22"), mode="rule")   # 14 days before 6 Dec
    assert d.action == "book" and any("latest booking day" in r for r in d.reasons)


def test_latest_booking_day_domestic_7_international_14():
    """Zaid, 25 Nov 2026: domestic bookings are booked by 7 days before departure, international by 14."""
    assert be.book_by_days(booking()) == 14 and be.book_by("2026-12-06", be.book_by_days(booking())) == "2026-11-22"
    dom = booking(airType="Domestic")
    assert be.book_by_days(dom) == 7 and be.book_by("2026-12-06", be.book_by_days(dom)) == "2026-11-29"
    assert be.book_by_days(booking(airType="")) == 14          # unknown route type: the earlier day
    flights = flights_with(lambda p: 9)
    d = be.decide(dom, flights, ts("2026-11-22"), mode="rule")    # 14 days out: a domestic booking may still wait
    assert not any("latest booking day" in r for r in d.reasons)
    d = be.decide(dom, flights, ts("2026-11-29"), mode="rule")    # 7 days out: book
    assert d.action == "book" and any("latest booking day (7 days before, domestic)" in r for r in d.reasons)


def test_book_now_mode_records_the_rule_advice():
    d = be.decide(booking(), flights_with(lambda p: 9), ts("2026-10-10"), mode="book_now")
    assert d.action == "book" and d.advice["wait"] is True


def test_warning_low_seats_and_seats_falling():
    flights = flights_with(lambda p: 3 if p.get("fareIdentifier") == "NDC_Xpress Value" else 9)
    d = be.decide(booking(), flights, ts("2026-10-10"), mode="rule")
    assert d.action == "book" and any("3 seat" in r for r in d.reasons)
    hist = [{"found": True, "seats": 8, "fareName": "NDC_Xpress Value", "price": 12969.5}]
    flights = flights_with(lambda p: 6 if p.get("fareIdentifier") == "NDC_Xpress Value" else 9)
    d = be.decide(booking(engine={"history": hist}), flights, ts("2026-10-10"), mode="rule")
    assert d.action == "book" and any("fell from 8 to 6" in r for r in d.reasons)


def test_group_needs_more_seats():
    flights = flights_with(lambda p: 6)
    b = booking(paxCount=5)
    d = be.decide(b, flights, ts("2026-10-10"), mode="rule")
    assert d.action == "book"          # 6 seats < 5 travellers + 2


def test_missing_flight_rechecks_then_needs_attention():
    flights = flights_with(drop_key=True)
    d1 = be.decide(booking(), flights, ts("2026-10-10"), mode="rule")
    assert d1.action == "wait" and d1.next_check_at == ts("2026-10-10") + be.CHECK_AFTER_MISSING_S
    d2 = be.decide(booking(engine={"history": [d1.observation.to_dict()]}), flights, ts("2026-10-10", 12), mode="rule")
    assert d2.action == "attention" and "closest flight" in d2.reasons[0]


def test_placeholder_names_are_never_booked():
    tj = FakeTJ()
    b = booking()
    b["passengerList"][0].update({"firstName": "Traveler 1", "lastName": "Lead", "passportNumber": "On File"})
    docs = {"b1": b}
    r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    eng = docs["b1"]["engine"]
    assert tj.books == 0 and eng["state"] == "needs_attention" and "real first and last name" in eng["attention"] and "passport number" in eng["attention"]


def test_book_error_is_never_retried():
    tj = FakeTJ(book_error="TripJack booking failed: timeout")
    docs = {"b1": booking()}
    r, clock = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    clock["t"] += 86400; r.run()
    assert tj.books == 1 and docs["b1"]["engine"]["state"] == "needs_attention" and "before trying again" in docs["b1"]["engine"]["attention"]


def test_one_search_shared_by_bookings_on_the_same_flight_date():
    tj = FakeTJ()
    docs = {"b1": booking(), "b2": booking(email="b@example.com")}
    r, _ = runner(docs, ON, ts("2026-10-10"), tj)
    r.run()
    assert tj.searches == 1 and docs["b1"]["engine"]["looks"] == 0.5 and docs["b2"]["engine"]["state"] == "awaiting_approval"


def test_bookings_without_a_tripjack_fare_are_left_to_the_team():
    tj = FakeTJ()
    docs = {"b1": booking(lockedFare=None)}
    r, _ = runner(docs, ON, ts("2026-10-10"), tj)
    r.run()
    assert docs["b1"]["engine"]["state"] == "manual" and tj.searches == 0


def test_nationality_codes():
    assert be.nationality_code("India (IND)") == "IN" and be.nationality_code("AE") == "AE" and be.nationality_code("Qatar") == "QA"
    assert be.nationality_code("Atlantis") is None


def test_unknown_seat_count_is_treated_as_risky():
    flights = tripjack.parse_offers(SEARCH)          # the real reply has no seat count on this flight
    d = be.decide(booking(), flights, ts("2026-10-10"), mode="rule")
    assert d.action == "wait" and d.next_check_at == ts("2026-10-10") + be.CHECK_EVERY_NEAR_S   # daily, not every 3 days
    d = be.decide(booking(), flights, ts("2026-11-01"), mode="rule")    # 35 days out
    assert d.action == "wait"
    d = be.decide(booking(), flights, ts("2026-11-08"), mode="rule")    # 28 days out
    assert d.action == "book" and any("doesn't show how many seats" in r for r in d.reasons)


def test_real_booking_details_reply():
    # TripJack test server, 6 Nov 2026: IX 435 COK-DXB booked with made-up passenger details.
    real = {"order": {"bookingId": "TJS112603342431", "amount": 12969.5, "status": "SUCCESS"},
            "itemInfos": {"AIR": {"travellerInfos": [{"pnrDetails": {"COK-DXB": "TESTPNR"}, "checkinStatusMap": {"COK-DXB": False},
                                                      "fN": "Flyvo", "lN": "Testpassenger"}]}},
            "status": {"success": True, "httpStatus": 200}}
    st = tripjack.parse_booking_status(real)
    assert st == {"pnrs": ["TESTPNR"], "tickets": [], "orderStatus": "SUCCESS", "amount": 12969.5}


def test_pnr_without_success_keeps_waiting():
    class PendingTJ(FakeTJ):
        def booking_details(self, key, booking_id, base_url=None):
            return {"order": {"status": "PENDING", "amount": 12969.5}, "itemInfos": {"AIR": {"travellerInfos": [{"pnrDetails": {"COK-DXB": "ABC123"}}]}}}
    tj = PendingTJ()
    docs = {"b1": booking()}
    r, clock = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run(); clock["t"] += br.PNR_POLL_S + 1; r.run()
    assert docs["b1"]["status"] == "Awaiting booking" and docs["b1"]["engine"]["state"] == "awaiting_pnr"


def test_model_advice_is_recorded_but_never_changes_the_decision():
    tj = FakeTJ()
    docs = {"b1": booking()}
    r, _ = runner(docs, ON, ts("2026-10-10"), tj)
    lows = json.load(open(os.path.join(HERE, "sample_cok_dxb_lows.json")))["lows"]
    # pretend our searches saw the Google lows for this date, shifted so 1 Oct is 66 days out of 6 Dec
    from datetime import date, timedelta
    shift = (date(2026, 12, 6) - date(2026, 11, 15)).days
    r.fares.history["COK-DXB_2026-12-06"] = {(date.fromisoformat(d) + timedelta(days=shift)).isoformat(): p for d, p in lows.items()}
    r.run()
    eng = docs["b1"]["engine"]
    assert eng["state"] == "awaiting_approval"                      # book_now mode: same decision as without the model
    assert eng["modelAdvice"]["model"] == "challenger_c" and eng["modelAdvice"]["signal"] in ("WAIT", "BOOK_NOW", "NO_SIGNAL")
    assert eng["history"][-1]["model"] == eng["modelAdvice"]["signal"]
