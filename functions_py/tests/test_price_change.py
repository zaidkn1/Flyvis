"""Price rises and drops are measured against the Price at payment (TripJack's price when the customer paid, 8 Nov 2026),
so Flyvo's markup never counts as a 'saving'; waiting stops once a rise has used up the markup. The Price at payment itself
is recorded with the payment confirmation (functions/price-at-payment.js), not by the runner."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import booking_engine as be, booking_runner as br, fare_api, fare_cache, markup, price_at_payment as pp
from test_review import FakeTJ as ReviewTJ, REAL_SEARCH, REAL_REVIEW, q, setup
from test_booking_engine import booking, flights_with, pap, runner, ts, FakeTJ, ON


def test_fare_check_saves_a_quote_with_cost_and_markup(monkeypatch):
    store = setup(monkeypatch, ReviewTJ(REAL_SEARCH, REAL_REVIEW))
    rules = markup.clean_rules([{"type": "fixed", "value": 500}])
    _, body = fare_api.run(store, q(price=12969.5 + 500), "k", "b", None, rules=rules)
    assert body["status"] == "ok" and body["quoteId"]
    quote = store.get_quote(body["quoteId"])
    assert quote["costTotal"] == 12969.5 and quote["markupTotal"] == 500 and quote["priceTotal"] == 13469.5
    assert quote["key"] == q()["key"] and quote["adults"] == 1
    assert "costTotal" not in str(body["review"])       # the browser only gets the id


def test_stop_loss():
    p = pp.read(pap(12000))
    assert pp.stop_loss_reason(p, 12300) is None                          # rise still covered by the markup
    assert "Stop-loss" in pp.stop_loss_reason(p, 12500)                   # rise has used up the markup
    assert pp.stop_loss_reason(p, 11000) is None                          # a drop: keep going
    # in rule mode a far-out booking waits, until the rise uses up the markup
    flights = flights_with(lambda p: 9)
    assert be.decide(booking(), flights, ts("2026-10-10"), mode="rule").action == "wait"
    d = be.decide(booking(priceAtPayment=pap(12469.5)), flights, ts("2026-10-10"), mode="rule")
    assert d.action == "book" and any("Stop-loss" in r for r in d.reasons)


def test_booked_writes_what_flyvo_covered_from_the_price_at_payment_not_the_customer_price():
    # booked at 12,969.5 (TripJack's reply in FakeTJ) after paying when TripJack's price was 12,669.5 (+ ₹500 markup)
    b = booking(priceAtPayment=pap(12669.5), engine={"state": "awaiting_pnr", "tripjackBookingId": "TJ1", "bookedTotal": 12969.5,
                                                    "bookedAtTs": ts("2026-10-10"), "nextCheckAt": 0})
    docs = {"b1": b}
    r, _ = runner(docs, ON, ts("2026-10-10"), FakeTJ())
    r.run()
    d = docs["b1"]
    assert d["status"] == "Booked" and d["flyvisCoveredPaise"] == 30000 and d["priceRisePaise"] == 30000
    assert d["customerSavingPaise"] == 30000 and d["flyvoResultPaise"] == 20000   # customer price 13,169.50 − 12,969.50
    public, engine, money = br.split_fields({k: v for k, v in d.items()})
    assert "customerSavingPaise" in public and "flyvisCoveredPaise" not in public and "priceAtPayment" not in public
    assert money["bookedFarePaise"] == 1296950 and engine["state"] == "booked"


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
    risen = booking(priceAtPayment=pap(12469.5))
    d = be.decide(risen, flights, ts("2026-10-01"))
    assert d.action == "book" and any("Stop-loss" in r for r in d.reasons)
    unknown = booking(priceAtPayment=None)               # Price at payment unknown: the team decides (27 Nov 2026)
    assert be.decide(unknown, flights, ts("2026-10-01")).action == "attention"
    low = be.decide(booking(), flights_with(lambda p: 3), ts("2026-10-01"))
    assert low.action == "book" and any("seat" in r for r in low.reasons)


def test_far_out_searches_dont_use_the_budget():
    docs = {"b1": booking()}
    r, _ = runner(docs, ON, ts("2026-10-01"), FakeTJ())
    r.run()
    e = docs["b1"]["engine"]
    assert e["state"] == "watching" and e.get("looks", 0) == 0 and e["farLooks"] == 1
