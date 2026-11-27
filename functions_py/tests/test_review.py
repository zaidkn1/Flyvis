"""Review step: TripJack's real replies (COK->DXB, 6 Dec 2026, test server) and the re-check flow."""
import json, os, sys, copy
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import fare_api, fare_cache, tripjack

HERE = os.path.dirname(os.path.abspath(__file__))
REAL_SEARCH = json.load(open(os.path.join(HERE, "sample_search_real.json")))
REAL_REVIEW = json.load(open(os.path.join(HERE, "sample_review.json")))
KEY = "IX435@2026-12-06T05:55"


def test_real_search_parses():
    flights = tripjack.parse_offers(REAL_SEARCH)
    assert flights and all(f["flightNumbers"] and None not in f["flightNumbers"] for f in flights)
    ix = next(f for f in flights if f["key"] == KEY)
    names = [f["fareName"] for f in ix["fares"]]
    assert "NDC_Xpress Value" in names
    assert all(f["total"] > 0 for f in ix["fares"])


def test_real_review_in_plain_words():
    r = tripjack.parse_review(REAL_REVIEW)
    assert r["key"] == KEY and r["fare"]["perAdult"] == 12969.5 and r["fare"]["refundable"] is True
    assert r["baggage"]["checkin"]["kg"] == 60 and r["baggage"]["checkin"]["pieces"] == 2
    rules = {x["kind"]: x["items"] for x in r["rules"]}
    assert rules["CANCELLATION"] == [{"when": "Up to 6 hours before departure", "text": "Refundable, minus the airline's cancellation fee."}]
    assert rules["DATECHANGE"][0]["text"] == "Airline fee ₹1,100 plus any difference in fare and taxes."
    assert rules["NO_SHOW"][0] == {"when": None, "text": "Only government taxes are refunded."}
    assert rules["SEAT_CHARGEABLE"][0]["text"] == "Seat selection is paid."
    assert r["smallPrint"] == ["Airline rules can change without notice."]
    pub = json.dumps(tripjack.public_view(r))
    assert "200" not in pub.replace("2026", "")                      # TripJack's own ₹200 fee is never shown
    assert "bookingId" not in pub and "_priceId" not in pub and r["_bookingId"]


def test_rule_windows_and_internal_lines():
    out = tripjack.parse_rules({"CANCELLATION": [
        {"policyInfo": "Non-Refundable", "st": "0", "et": "4"},
        {"policyInfo": "Ticket voiding is not permitted__nls__Refundable subject to cancellation penalty", "amount": 3500, "st": "4", "et": "72"},
        {"policyInfo": "Refundable subject to cancellation penalty", "amount": 3000, "st": "72", "et": "8760"}]})
    items = out["rules"][0]["items"]
    assert items[0] == {"when": "Within 4 hours of departure", "text": "Not refundable."}
    assert items[1] == {"when": "Between 3 days and 4 hours before departure", "text": "Airline fee ₹3,500 — Refundable, minus the airline's cancellation fee."}
    assert items[2]["when"] == "Up to 3 days before departure"
    assert out["internal"] == ["Ticket voiding is not permitted"]


class FakeTJ:
    def __init__(self, search_reply, review_reply, expire_saved_ids=False):
        self.search_reply, self.review_reply = search_reply, review_reply
        self.searches = self.reviews = 0
        self.expired = set()
        self.expire_saved_ids = expire_saved_ids

    def search(self, *a, **k):
        self.searches += 1
        return self.search_reply

    def review(self, key, price_id, **k):
        self.reviews += 1
        if price_id in self.expired:
            raise tripjack.TripjackError("TripJack review failed: price expired")
        return self.review_reply


def q(price=12970, fare_name="NDC_Xpress Value", kg=15, index=None, key=KEY):
    flights = tripjack.parse_offers(REAL_SEARCH)
    ix = next((f for f in flights if f["key"] == KEY), None)
    idx = index if index is not None else next(f["index"] for f in ix["fares"] if f["fareName"] == fare_name)
    return {"origin": "COK", "destination": "DXB", "date": "2026-12-06", "adults": 1, "mode": "review",
            "key": key, "fare": idx, "kg": kg, "price": price, "fareName": fare_name}


def setup(monkeypatch, tj, saved=True):
    store = fare_cache.MemoryStore()
    monkeypatch.setattr(tripjack, "search", tj.search)
    monkeypatch.setattr(tripjack, "review", tj.review)
    if saved:
        fare_api.run(store, {**q(), "mode": "list"}, "k", "b", None)
    return store


def test_review_uses_saved_fare_then_reuses_review(monkeypatch):
    tj = FakeTJ(REAL_SEARCH, REAL_REVIEW)
    store = setup(monkeypatch, tj)
    for _ in range(3):
        status, body = fare_api.run(store, q(), "k", "b", None)
        assert status == 200 and body["status"] == "ok" and body["priceChanged"] is False
    assert tj.searches == 1 and tj.reviews == 1          # one search for the list, one review for three opens
    assert body["review"]["rules"] and "_bookingId" not in json.dumps(body)


def test_price_change_is_reported(monkeypatch):
    tj = FakeTJ(REAL_SEARCH, REAL_REVIEW)
    store = setup(monkeypatch, tj)
    status, body = fare_api.run(store, q(price=12500), "k", "b", None)
    assert body["priceChanged"] is True and body["previousPrice"] == 12500 and body["price"] == 12970


def test_expired_price_id_triggers_one_fresh_search(monkeypatch):
    tj = FakeTJ(REAL_SEARCH, REAL_REVIEW)
    store = setup(monkeypatch, tj)
    doc = store.get(fare_cache.cache_id("COK", "DXB", "2026-12-06", 1))
    for f in doc["flights"]:
        for x in f["fares"]:
            tj.expired.add(x["_priceId"])
    # the fresh search returns new price IDs
    fresh = copy.deepcopy(REAL_SEARCH)
    for it in fresh["searchResult"]["tripInfos"]["ONWARD"]:
        for p in it["totalPriceList"]:
            p["id"] = p["id"] + "-new"
    tj.search_reply = fresh
    doc["fetchedAt"] -= 3600; store.save_ready(fare_cache.cache_id("COK", "DXB", "2026-12-06", 1), doc)
    status, body = fare_api.run(store, q(), "k", "b", None)
    assert status == 200 and body["status"] == "ok"
    assert tj.searches == 2 and tj.reviews == 2


def test_flight_gone_offers_closest_alternatives(monkeypatch):
    tj = FakeTJ(REAL_SEARCH, REAL_REVIEW)
    store = setup(monkeypatch, tj, saved=False)
    gone = copy.deepcopy(REAL_SEARCH)
    gone["searchResult"]["tripInfos"]["ONWARD"] = [it for it in gone["searchResult"]["tripInfos"]["ONWARD"]
                                                   if not any(s["fD"]["fN"] == "435" for s in it["sI"])]
    tj.search_reply = gone
    status, body = fare_api.run(store, q(), "k", "b", None)
    assert status == 200 and body["status"] == "gone"
    alts = body["alternatives"]
    assert 1 <= len(alts) <= 3 and all(a["key"] != KEY for a in alts)
    assert all(any((x["baggage"]["checkin"]["kg"] or 0) >= 15 for x in a["fares"]) for a in alts)
    assert "_priceId" not in json.dumps(body)


def test_validate_review_args():
    from datetime import datetime, timedelta
    day = (datetime.now(fare_api.IST).date() + timedelta(days=20)).isoformat()
    good, _ = fare_api.validate({"from": "COK", "to": "DXB", "date": day, "mode": "review", "key": "IX435+EK2@" + day + "T05:55",
                                 "fare": "2", "kg": "15", "price": "12970", "fareName": "PUBLISHED"})
    assert good["key"].startswith("IX435") and good["fare"] == 2 and good["kg"] == 15 and good["price"] == 12970
    assert fare_api.validate({"from": "COK", "to": "DXB", "date": day, "mode": "review", "key": "<script>"})[0] is None
