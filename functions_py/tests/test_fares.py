import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import pytest
import fare_cache, tripjack

HERE = os.path.dirname(os.path.abspath(__file__))
SAMPLE = json.load(open(os.path.join(HERE, "sample_search.json")))


def test_one_entry_per_flight_cheapest_economy_first():
    offers = tripjack.parse_offers(SAMPLE)
    assert [o["flightNumbers"] for o in offers] == [["AI 933", "AI 983"], ["6E 1475"]]
    six_e = offers[1]
    assert six_e["fare"]["total"] == 10400            # cheapest ECONOMY fare, business fare ignored
    assert six_e["fare"]["refundable"] is False
    assert six_e["seatsLeft"] == 9
    # every economy fare is kept so the baggage filter can pick a real fare (never an estimate)
    assert [(f["total"], f["baggage"]["checkin"]["kg"], f["index"]) for f in six_e["fares"]] == [(10400, 0.0, 0), (11250.5, 30.0, 1)]
    assert six_e["fares"][1]["seatsLeft"] == 4 and six_e["fares"][1]["refundable"] is True


def test_baggage_parsed_never_invented():
    offers = {o["airlineCode"]: o for o in tripjack.parse_offers(SAMPLE)}
    assert offers["6E"]["baggage"]["checkin"] == {"text": "None", "kg": 0.0, "pieces": 0}
    assert offers["6E"]["baggage"]["cabin"]["kg"] == 7
    assert offers["AI"]["baggage"]["checkin"]["kg"] == 46 and offers["AI"]["baggage"]["checkin"]["pieces"] == 2
    assert tripjack.parse_baggage(None).to_dict() == {"text": None, "kg": None, "pieces": None}


def test_notes_deduplicated_and_voiding_kept_internal():
    six_e = [o for o in tripjack.parse_offers(SAMPLE) if o["airlineCode"] == "6E"][0]
    assert six_e["notes"] == ["International partner booking: Changes or reissues may take 24-36 hours.",
                              "Refunds: Timelines may vary due to supplier processing."]
    assert six_e["fares"][0]["_internalNotes"] == ["Ticket voiding is not permitted under any circumstances."]
    pub = json.dumps(tripjack.public_view(six_e))
    assert "_priceId" not in pub and "_internalNotes" not in pub and "voiding" not in pub


def test_connection_details():
    ai = [o for o in tripjack.parse_offers(SAMPLE) if o["airlineCode"] == "AI"][0]
    assert ai["stops"] == 1 and ai["layovers"] == [{"airport": "BOM", "minutes": 150}]
    assert ai["durationMin"] == 375 and ai["key"] == "AI933+AI983@2026-12-10T06:00"


class Clock:
    def __init__(self, t=1_000_000.0): self.t = t
    def __call__(self): return self.t
    def sleep(self, s): self.t += s


def test_second_customer_gets_saved_fares_without_a_new_search():
    store, clock, calls = fare_cache.MemoryStore(), Clock(), []
    fetch = lambda: calls.append(1) or [{"x": 1}]
    a = fare_cache.get_fares(store, "cok", "dxb", "2026-12-10", 1, fetch, clock=clock, sleep=clock.sleep)
    clock.t += 3 * 3600
    b = fare_cache.get_fares(store, "COK", "DXB", "2026-12-10", 1, fetch, clock=clock, sleep=clock.sleep)
    assert (a.source, b.source, len(calls)) == ("fresh", "saved", 1)
    assert store.usage["1970-01-12"]["looks"] == 1


def test_list_refreshes_after_6h_but_date_tap_accepts_24h():
    store, clock, calls = fare_cache.MemoryStore(), Clock(), []
    fetch = lambda: calls.append(1) or [{"fare": 1}]
    fare_cache.get_fares(store, "COK", "DXB", "2026-12-10", 1, fetch, clock=clock, sleep=clock.sleep)
    clock.t += 10 * 3600
    tap = fare_cache.get_fares(store, "COK", "DXB", "2026-12-10", 1, fetch, reason="date_tap",
                               max_age_s=fare_cache.PRICE_MAX_AGE_S, clock=clock, sleep=clock.sleep)
    assert tap.source == "saved" and len(calls) == 1
    lst = fare_cache.get_fares(store, "COK", "DXB", "2026-12-10", 1, fetch, clock=clock, sleep=clock.sleep)
    assert lst.source == "fresh" and len(calls) == 2


def test_waits_for_search_already_running():
    store, clock = fare_cache.MemoryStore(), Clock()
    doc = fare_cache.cache_id("COK", "DXB", "2026-12-10", 1)
    assert store.try_claim(doc, clock(), 45, fare_cache.LIST_MAX_AGE_S)       # first visitor is mid-search
    def other_finishes(s):
        clock.t += s
        if clock.t > 1_000_002:
            store.save_ready(doc, {"status": "ready", "fetchedAt": clock.t, "flights": [{"y": 2}]})
    r = fare_cache.get_fares(store, "COK", "DXB", "2026-12-10", 1, lambda: pytest.fail("must not search twice"),
                             clock=clock, sleep=other_finishes)
    assert r.status == "ok" and r.flights == [{"y": 2}]


def test_tripjack_failure_keeps_older_saved_fares():
    store, clock = fare_cache.MemoryStore(), Clock()
    fare_cache.get_fares(store, "COK", "DXB", "2026-12-10", 1, lambda: [{"old": 1}], clock=clock, sleep=clock.sleep)
    clock.t += 7 * 3600
    def boom(): raise tripjack.TripjackError("down")
    r = fare_cache.get_fares(store, "COK", "DXB", "2026-12-10", 1, boom, clock=clock, sleep=clock.sleep)
    assert r.status == "ok" and r.flights == [{"old": 1}] and r.message == "stale"
    doc = store.get(fare_cache.cache_id("COK", "DXB", "2026-12-10", 1))
    assert doc["status"] == "ready" and doc["fetchingUntil"] == 0


def test_failure_with_nothing_saved_is_an_honest_error():
    store, clock = fare_cache.MemoryStore(), Clock()
    def boom(): raise tripjack.TripjackError("down")
    r = fare_cache.get_fares(store, "COK", "DXB", "2026-12-10", 1, boom, clock=clock, sleep=clock.sleep)
    assert r.status == "error" and r.flights == []


def test_visitor_limit_only_counts_new_searches():
    store, clock = fare_cache.MemoryStore(), Clock()
    for i in range(fare_cache.FRESH_SEARCHES_PER_VISITOR_HOUR):
        assert fare_cache.get_fares(store, "COK", "DXB", f"2026-12-{i+1:02d}", 1, lambda: [{}], visitor_key="v",
                                    clock=clock, sleep=clock.sleep).status == "ok"
    over = fare_cache.get_fares(store, "COK", "DXB", "2026-12-28", 1, lambda: [{}], visitor_key="v", clock=clock, sleep=clock.sleep)
    assert over.status == "limited"
    again = fare_cache.get_fares(store, "COK", "DXB", "2026-12-01", 1, lambda: [{}], visitor_key="v", clock=clock, sleep=clock.sleep)
    assert again.status == "ok" and again.source == "saved"


def test_horizon_is_135_days():
    from datetime import datetime, timedelta
    import fare_api
    d = lambda n: (datetime.now(fare_api.IST).date() + timedelta(days=n)).isoformat()
    assert fare_api.validate({"from": "COK", "to": "DXB", "date": d(135)})[0] is not None
    q, msg = fare_api.validate({"from": "COK", "to": "DXB", "date": d(136)})
    assert q is None and "135 days" in msg
    assert fare_api.validate({"from": "COK", "to": "DXB", "date": d(-1)})[0] is None
