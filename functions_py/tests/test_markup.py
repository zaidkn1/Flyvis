"""Markup rules: matching, amounts, and customer prices from the fare service (TripJack cost stays saved)."""
import json, os, sys
from datetime import datetime, timedelta, timezone
import pytest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import fare_api, fare_cache, markup, tripjack
from test_review import FakeTJ, REAL_SEARCH, REAL_REVIEW, KEY, q, setup

NOW = datetime(2026, 11, 7, 10, 0, tzinfo=timezone(timedelta(hours=5, minutes=30))).timestamp()   # Sat 7 Nov, IST


def ctx(**k):
    base = {"origin": "COK", "destination": "DXB", "date": "2026-12-06", "today": "2026-11-07", "airline": "IX", "stops": 0, "fare": 12000.0}
    base.update(k)
    return base


def rules(*rs):
    return markup.clean_rules([{"type": "fixed", "value": 100, **r} for r in rs])


def test_fixed_and_percent_with_caps():
    assert markup.amount(markup.normalize({"type": "fixed", "value": 350}), 12000) == 350
    p = markup.normalize({"type": "percent", "value": 3})
    assert markup.amount(p, 12345) == 370                               # 370.35 -> ₹370
    capped = markup.normalize({"type": "percent", "value": 5, "minAmount": 200, "maxAmount": 500})
    assert markup.amount(capped, 2000) == 200 and markup.amount(capped, 20000) == 500
    assert markup.amount(None, 12000) == 0


def test_bad_rules_are_refused_with_a_reason():
    for bad, words in [({"type": "percent", "value": 60}, "at most 50%"), ({"type": "fixed", "value": -5}, "0 or more"),
                       ({"type": "fixed", "value": 1, "origin": "KOCHI"}, "3-letter"),
                       ({"type": "fixed", "value": 1, "travelFrom": "2026-12-10", "travelTo": "2026-12-01"}, "start is after"),
                       ({"type": "fixed", "value": 1, "leadMin": 30, "leadMax": 10}, "minimum is above")]:
        with pytest.raises(ValueError, match=words):
            markup.normalize(bad)
    assert markup.clean_rules([{"type": "percent", "value": 99}, {"type": "fixed", "value": 5, "active": False}]) == []


def test_conditions():
    r = lambda **k: rules(k)[0]
    assert markup.matches(r(origin="COK", destination="DXB"), ctx())
    assert not markup.matches(r(origin="DXB", destination="COK"), ctx())
    assert markup.matches(r(origin="DXB", destination="COK", bothWays=True), ctx())
    assert markup.matches(r(market="india_gulf"), ctx()) and not markup.matches(r(market="domestic"), ctx())
    assert markup.matches(r(market="domestic"), ctx(origin="DEL", destination="BOM"))
    assert markup.matches(r(market="gulf_gulf"), ctx(origin="DXB", destination="DOH"))
    assert markup.matches(r(airlines=["ix", "6E"]), ctx()) and not markup.matches(r(airlines=["EK"]), ctx())
    assert not markup.matches(r(stops="connecting"), ctx()) and markup.matches(r(stops="connecting"), ctx(stops=1))
    assert markup.matches(r(travelFrom="2026-12-01", travelTo="2026-12-31"), ctx())
    assert not markup.matches(r(travelFrom="2026-12-07"), ctx())
    assert markup.matches(r(saleFrom="2026-11-01", saleTo="2026-11-07"), ctx())
    assert not markup.matches(r(saleTo="2026-11-06"), ctx())
    assert markup.matches(r(leadMin=29, leadMax=29), ctx()) and not markup.matches(r(leadMax=14), ctx())
    assert markup.matches(r(weekdays=[6]), ctx()) and not markup.matches(r(weekdays=[0, 1]), ctx())     # 6 Dec 2026 is a Sunday
    assert markup.matches(r(fareMin=10000, fareMax=15000), ctx()) and not markup.matches(r(fareMin=13000), ctx())


def test_priority_then_specific_then_newest():
    rs = rules({"name": "all", "value": 100}, {"name": "COK-DXB", "origin": "COK", "destination": "DXB", "value": 300},
               {"name": "IX", "airlines": ["IX"], "value": 200})
    assert markup.pick(rs, ctx())["name"] == "COK-DXB"                  # 2 conditions beats 1
    rs[0]["priority"] = 5
    assert markup.pick(rs, ctx())["name"] == "all"                      # priority first
    a, b = rules({"name": "old", "airlines": ["IX"], "updatedAt": "2026-11-01"}, {"name": "new", "airlines": ["IX"], "updatedAt": "2026-11-05"})
    assert markup.pick([a, b], ctx())["name"] == "new"
    assert markup.pick(rules({"airlines": ["EK"]}), ctx()) is None


def test_results_include_markup_and_hide_it(monkeypatch):
    tj = FakeTJ(REAL_SEARCH, REAL_REVIEW)
    store = setup(monkeypatch, tj)
    raw_status, raw = fare_api.run(store, {**q(), "mode": "list"}, "k", "b", None)
    rs = rules({"name": "IX ₹500", "airlines": ["IX"], "value": 500})
    status, body = fare_api.run(store, {**q(), "mode": "list"}, "k", "b", None, rules=rs)
    assert status == 200 and tj.searches == 1
    before = {f["key"]: f for f in raw["flights"]}
    for f in body["flights"]:
        add = 500 if f["airlineCode"] == "IX" else 0
        assert f["fare"]["perAdult"] == before[f["key"]]["fare"]["perAdult"] + add
        assert [x["perAdult"] for x in f["fares"]] == sorted(x["perAdult"] + add for x in before[f["key"]]["fares"])
    totals = [f["fare"]["total"] for f in body["flights"]]
    assert totals == sorted(totals)
    text = json.dumps(body)
    assert "_markup" not in text and "IX \\u20b9500" not in text
    ix = next(f for f in body["flights"] if f["key"] == KEY)
    assert "base" not in ix["fare"] and "taxes" not in ix["fare"]       # cost + taxes would reveal the margin
    # the saved fares are still TripJack's cost (the booking engine uses them)
    doc = store.get(fare_cache.cache_id("COK", "DXB", "2026-12-06", 1))
    saved = next(f for f in doc["flights"] if f["key"] == KEY)
    assert saved["fare"]["perAdult"] == before[KEY]["fare"]["perAdult"]
    # the date row's cheapest price includes markup too
    _, row = fare_api.run(store, {**q(), "mode": "price"}, "k", "b", None, rules=rules({"value": 250}))
    assert row["cheapest"] == raw["flights"][0]["fare"]["perAdult"] + 250


def test_review_price_includes_markup_and_matches_what_the_customer_saw(monkeypatch):
    tj = FakeTJ(REAL_SEARCH, REAL_REVIEW)
    store = setup(monkeypatch, tj)
    rs = rules({"airlines": ["IX"], "type": "percent", "value": 2})     # 2% of 12,969.5 = 259.39 -> ₹259
    status, body = fare_api.run(store, q(price=12969.5 + 259), "k", "b", None, rules=rs)
    assert status == 200 and body["status"] == "ok" and body["priceChanged"] is False
    assert body["review"]["fare"]["perAdult"] == 12969.5 + 259 and body["price"] == round(12969.5 + 259)
    assert "base" not in body["review"]["fare"] and "_markup" not in json.dumps(body)
    # without markup the customer's marked-up price would read as a change
    _, plain = fare_api.run(store, q(price=12969.5 + 259), "k", "b", None)
    assert plain["priceChanged"] is True and plain["price"] == 12970


def test_no_rules_changes_nothing(monkeypatch):
    tj = FakeTJ(REAL_SEARCH, REAL_REVIEW)
    store = setup(monkeypatch, tj)
    assert fare_api.run(store, {**q(), "mode": "list"}, "k", "b", None) == fare_api.run(store, {**q(), "mode": "list"}, "k", "b", None, rules=[])
