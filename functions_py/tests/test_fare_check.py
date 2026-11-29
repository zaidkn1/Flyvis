"""Admin "Check current fare": reuses saved TripJack data, never books, says how old the price is."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import fare_cache, fare_check
from test_review import FakeTJ, REAL_SEARCH, REAL_REVIEW, KEY
from test_booking_engine import booking, pap

T0 = 1_000_000.0


def clock_at(t):
    return lambda: t


def test_first_check_spends_one_search_and_one_review_then_reuses_both():
    store, tj = fare_cache.MemoryStore(), FakeTJ(REAL_SEARCH, REAL_REVIEW)
    b = booking()
    r = fare_check.check(b, store, "k", "u", clock_at(T0), tj)
    assert r["status"] == "ok" and r["confirmed"] is True and r["fromSaved"] is False
    assert r["costTotal"] == 12969.5 and r["costAtPayment"] == 12969.5 and r["change"] == 0 and r["flyvoCoversIfBookedNow"] == 0
    assert (tj.searches, tj.reviews) == (1, 1)
    # a few minutes later (admin clicks again): nothing new is asked of TripJack
    r2 = fare_check.check(b, store, "k", "u", clock_at(T0 + 300), tj)
    assert r2["fromSaved"] is True and r2["status"] == "ok" and (tj.searches, tj.reviews) == (1, 1)
    assert r2["checkedAt"] == T0       # the price is as old as the review it came from
    # 40 minutes later the review (10 min) is stale but the saved search (1 h) is still used: one new review only
    r3 = fare_check.check(b, store, "k", "u", clock_at(T0 + 2400), tj)
    assert (tj.searches, tj.reviews) == (1, 2) and r3["checkedAt"] == T0 + 2400
    # 2 hours later both are stale: a new search and a new review
    fare_check.check(b, store, "k", "u", clock_at(T0 + 7200), tj)
    assert (tj.searches, tj.reviews) == (2, 3)


def test_rise_and_drop_against_the_price_at_payment():
    store, tj = fare_cache.MemoryStore(), FakeTJ(REAL_SEARCH, REAL_REVIEW)
    rise = fare_check.check(booking(priceAtPayment=pap(11969.5)), store, "k", "u", clock_at(T0), tj)        # paid when TripJack was 11,969.50
    assert rise["change"] == 1000 and rise["flyvoCoversIfBookedNow"] == 1000 and rise["flyvoResultIfBookedNow"] == -500
    assert rise["paid"] == 12469.5 and rise["markupTotal"] == 500
    drop = fare_check.check(booking(priceAtPayment=pap(13969.5)), store, "k", "u", clock_at(T0), tj)
    assert drop["change"] == -1000 and drop["flyvoCoversIfBookedNow"] == 0
    unknown = booking(priceAtPayment=None)
    r = fare_check.check(unknown, store, "k", "u", clock_at(T0), tj)
    assert r["status"] == "ok" and "change" not in r and r["costAtPayment"] is None


def test_review_failure_falls_back_to_the_search_price():
    class Broken(FakeTJ):
        def review(self, *a, **k):
            raise RuntimeError("expired")
    r = fare_check.check(booking(), fare_cache.MemoryStore(), "k", "u", clock_at(T0), Broken(REAL_SEARCH, REAL_REVIEW))
    assert r["status"] == "ok" and r["confirmed"] is False and r["costTotal"] > 0


def test_expected_problems_are_answers_not_crashes():
    store, tj = fare_cache.MemoryStore(), FakeTJ(REAL_SEARCH, REAL_REVIEW)
    assert fare_check.check(booking(lockedFare={}), store, "k", "u", clock_at(T0), tj)["status"] == "unavailable"
    assert fare_check.check(booking(pnr="ABC123"), store, "k", "u", clock_at(T0), tj)["status"] == "closed"
    assert fare_check.check(booking(status="Cancelled"), store, "k", "u", clock_at(T0), tj)["status"] == "closed"
    assert tj.searches == 0
    gone = booking(); gone["lockedFare"] = {**gone["lockedFare"], "fareKey": "XX999@2026-12-06T05:55"}
    assert fare_check.check(gone, store, "k", "u", clock_at(T0), tj)["status"] == "gone"

    class Down(FakeTJ):
        def search(self, *a, **k):
            raise RuntimeError("timeout")
    r = fare_check.check(booking(), fare_cache.MemoryStore(), "k", "u", clock_at(T0), Down(REAL_SEARCH, REAL_REVIEW))
    assert r["status"] == "error" and r["message"]


def test_the_answer_holds_no_customer_details():
    r = fare_check.check(booking(), fare_cache.MemoryStore(), "k", "u", clock_at(T0), FakeTJ(REAL_SEARCH, REAL_REVIEW))
    s = str(r)
    for bad in ("Anu", "Joseph", "Z1234567", "anu@example.com", "98470", "_priceId", "_bookingId"):
        assert bad not in s
