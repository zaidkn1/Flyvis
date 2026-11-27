"""Price drops and rises after payment are measured against TripJack's cost at payment (8 Nov 2026), so Flyvo's markup
never counts as a 'saving'; waiting stops once a rise has used up the markup."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import booking_engine as be, booking_runner as br, fare_api, fare_cache, markup
from test_review import FakeTJ as ReviewTJ, REAL_SEARCH, REAL_REVIEW, q, setup
from test_booking_engine import booking, flights_with, runner, ts, FakeTJ, ON


def test_fare_check_saves_a_quote_with_cost_and_markup(monkeypatch):
    store = setup(monkeypatch, ReviewTJ(REAL_SEARCH, REAL_REVIEW))
    rules = markup.clean_rules([{"type": "fixed", "value": 500}])
    _, body = fare_api.run(store, q(price=12969.5 + 500), "k", "b", None, rules=rules)
    assert body["status"] == "ok" and body["quoteId"]
    quote = store.get_quote(body["quoteId"])
    assert quote["costTotal"] == 12969.5 and quote["markupTotal"] == 500 and quote["priceTotal"] == 13469.5
    assert quote["key"] == q()["key"] and quote["adults"] == 1
    assert "costTotal" not in str(body["review"])       # the browser only gets the id


def _quote_booking(store, **quote):
    base = {"key": booking()["lockedFare"]["fareKey"], "adults": 1, "costTotal": 12969.5, "markupTotal": 500, "priceTotal": 13469.5,
            "pricePerAdult": 13469.5}
    base.update(quote)
    store.save_quote("qid1", base)
    b = booking()
    del b["engine"]
    b["lockedFare"] = {**b["lockedFare"], "quoteId": "qid1"}
    return b


def test_runner_copies_the_quote_even_when_the_engine_is_off():
    store = fare_cache.MemoryStore()
    docs = {"b1": _quote_booking(store)}
    r = br.Runner(br.MemoryBookings(docs, {}), store, "k", "b", clock=lambda: ts("2026-10-10"), tj=FakeTJ())
    assert r.run()["ran"] is False
    assert docs["b1"]["engine"]["quote"]["ok"] is True and docs["b1"]["costAtPaymentPaise"] == 1296950
    store2 = fare_cache.MemoryStore()
    docs = {"b1": _quote_booking(store2, key="6E1@2026-12-06T01:00")}
    br.Runner(br.MemoryBookings(docs, {}), store2, "k", "b", clock=lambda: ts("2026-10-10"), tj=FakeTJ()).run()
    assert docs["b1"]["engine"]["quote"] == {"ok": False, "reason": "quote is for a different flight"}
    assert "costAtPaymentPaise" not in docs["b1"]


def test_stop_loss():
    q = {"ok": True, "costTotal": 12000, "markupTotal": 500}
    assert be.stop_loss(q, {"total": 12300}) is None                          # rise still covered by the markup
    assert "Stop-loss" in be.stop_loss(q, {"total": 12500})                   # rise has used up the markup
    assert be.stop_loss(q, {"total": 11000}) is None                          # a drop: keep going
    assert "unknown" in be.stop_loss({"ok": False}, {"total": 12000})
    # in rule mode a far-out booking waits, until the rise uses up the markup
    flights = flights_with(lambda p: 9)
    assert be.decide(booking(), flights, ts("2026-10-10"), mode="rule").action == "wait"
    b = booking(engine={"quote": {"ok": True, "costTotal": 12469.5, "markupTotal": 500, "priceTotal": 12969.5}})
    d = be.decide(b, flights, ts("2026-10-10"), mode="rule")
    assert d.action == "book" and any("Stop-loss" in r for r in d.reasons)


def test_price_change_rise_drop_and_margin():
    q = {"ok": True, "costTotal": 12000, "markupTotal": 500, "priceTotal": 12500}
    assert be.price_change(q, 12300) == {"change": 300, "rise": 300, "drop": 0, "margin": 200}
    assert be.price_change(q, 11300) == {"change": -700, "rise": 0, "drop": 700, "margin": 1200}
    assert be.price_change({"ok": False}, 12000) is None


def test_booked_writes_what_flyvo_covered_from_the_cost_not_the_marked_up_price():
    # booked at 12,969.5 (TripJack's reply in FakeTJ) after paying when TripJack's price was 12,669.5 (+ ₹500 markup)
    b = booking(engine={"quote": {"ok": True, "costTotal": 12669.5, "markupTotal": 500, "priceTotal": 13169.5}, "state": "awaiting_pnr",
                        "tripjackBookingId": "TJ1", "bookedTotal": 12969.5, "bookedAtTs": ts("2026-10-10"), "nextCheckAt": 0})
    docs = {"b1": b}
    r, _ = runner(docs, ON, ts("2026-10-10"), FakeTJ())
    r.run()
    d = docs["b1"]
    assert d["status"] == "Booked" and d["flyvisCovered"] == 300            # the customer's price was locked: they saved ₹300
    assert d["engine"]["priceChange"] == {"change": 300, "rise": 300, "drop": 0, "margin": 200}


def test_far_out_bookings_are_watched_weekly_in_either_mode():
    # 6 Dec flight, today 1 Oct = 66 days out
    flights = flights_with(lambda p: 9)
    for mode in ("book_now", "rule"):
        d = be.decide(booking(), flights, ts("2026-10-01"), mode=mode)
        assert d.action == "wait" and "watching weekly" in d.reasons[0]
        assert d.next_check_at == ts("2026-10-01") + 6 * 86400        # next check lands on the 60-days-out day
    d = be.decide(booking(), flights, ts("2026-09-01"), mode="book_now")    # 96 days out: a full week
    assert d.next_check_at == ts("2026-09-01") + be.CHECK_EVERY_WEEK_S
    # from 60 days the normal mode decides
    assert be.decide(booking(), flights, ts("2026-10-07"), mode="book_now").action == "book"
    # switch off -> as before
    assert be.decide(booking(), flights, ts("2026-10-01"), mode="book_now", far_watch=False).action == "book"


def test_far_out_still_books_on_the_stop_loss_and_warning_signs():
    flights = flights_with(lambda p: 9)
    risen = booking(engine={"quote": {"ok": True, "costTotal": 12469.5, "markupTotal": 500, "priceTotal": 12969.5}})
    d = be.decide(risen, flights, ts("2026-10-01"))
    assert d.action == "book" and any("Stop-loss" in r for r in d.reasons)
    unknown = booking(engine={"quote": {"ok": False, "reason": "quote not found"}})
    assert be.decide(unknown, flights, ts("2026-10-01")).action == "book"
    low = be.decide(booking(), flights_with(lambda p: 3), ts("2026-10-01"))
    assert low.action == "book" and any("seat" in r for r in low.reasons)


def test_far_out_searches_dont_use_the_budget():
    docs = {"b1": booking()}
    r, _ = runner(docs, ON, ts("2026-10-01"), FakeTJ())
    r.run()
    e = docs["b1"]["engine"]
    assert e["state"] == "watching" and e.get("looks", 0) == 0 and e["farLooks"] == 1
