"""Fare-rule policies: add to, replace or hide TripJack's rules for a route / dates / flight."""
import json, os, sys
import pytest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import fare_api, policy, tripjack
from test_review import FakeTJ, REAL_SEARCH, REAL_REVIEW, KEY, q, setup

OURS = [{"when": "Before your ticket is issued", "text": "Full refund."}]


def pol(**k):
    base = {"name": "t", "sections": {"CANCELLATION": {"mode": "replace", "items": OURS}}}
    base.update(k)
    return policy.clean_rules([base])


def review():
    return tripjack.parse_review(REAL_REVIEW)


def apply(rules, **k):
    a = {"origin": "COK", "destination": "DXB", "travel_date": "2026-12-06", "key": KEY, "airline": "IX"}
    a.update(k)
    return policy.apply_to_review(review(), rules, a["origin"], a["destination"], a["travel_date"], a["key"], a["airline"])


def kinds(r):
    return {x["kind"]: x["items"] for x in r["rules"]}


def test_modes():
    base = kinds(review())
    r = apply(pol())
    assert kinds(r)["CANCELLATION"] == [dict(OURS[0], by="flyvo")]
    assert [i["text"] for i in kinds(r)["DATECHANGE"]] == [i["text"] for i in base["DATECHANGE"]]   # untouched
    add = apply(pol(sections={"DATECHANGE": {"mode": "add", "items": [{"text": "Flyvo charges no extra fee."}]}}))
    assert [i["by"] for i in kinds(add)["DATECHANGE"]] == ["airline"] * len(base["DATECHANGE"]) + ["flyvo"]
    hid = apply(pol(sections={"SEAT_CHARGEABLE": {"mode": "hide"}}))
    assert "SEAT_CHARGEABLE" not in kinds(hid)
    n = apply(pol(sections={}, notes={"mode": "replace", "items": ["Carry your passport."]}))
    assert n["notes"] == ["Carry your passport."]
    assert r["rulesBy"] == "mixed" and r["_airlineRules"] == review()["rules"]
    allours = apply(pol(sections={k: {"mode": "replace", "items": OURS} for k in policy.KINDS}))
    assert allours["rulesBy"] == "flyvo" and allours["smallPrint"] == []


def test_conditions_and_priority():
    assert apply(pol(origin="COK", destination="DXB"))["rulesBy"] == "mixed"
    assert "rulesBy" not in apply(pol(origin="DXB", destination="COK"))
    assert apply(pol(origin="DXB", destination="COK", bothWays=True))["rulesBy"] == "mixed"
    assert apply(pol(flightNumbers=["ix 435"]))["rulesBy"] == "mixed"
    assert "rulesBy" not in apply(pol(flightNumbers=["IX436"]))
    assert apply(pol(flightNumbers=["IX436"]), key="IX435+IX436@2026-12-06T05:55")["rulesBy"] == "mixed"
    assert apply(pol(travelFrom="2026-12-06", travelTo="2026-12-06"))["rulesBy"] == "mixed"
    assert "rulesBy" not in apply(pol(travelFrom="2026-12-07"))
    general = pol(name="all")[0]
    flight = policy.clean_rules([{"name": "IX435", "flightNumbers": ["IX435"], "sections": {"CANCELLATION": {"mode": "hide"}}}])[0]
    assert "CANCELLATION" not in kinds(apply([general, flight]))        # the flight rule is more specific
    general["priority"] = 3
    assert kinds(apply([general, flight]))["CANCELLATION"][0]["by"] == "flyvo"


def test_bad_rules():
    for bad, words in [({"sections": {"CANCELLATION": {"mode": "replace", "items": []}}}, "write Flyvo"),
                       ({"sections": {}}, "changes nothing"), ({"flightNumbers": ["435"], "sections": {"NO_SHOW": {"mode": "hide"}}}, "doesn't look right"),
                       ({"origin": "KOCHI", "sections": {"NO_SHOW": {"mode": "hide"}}}, "3-letter")]:
        with pytest.raises(ValueError, match=words):
            policy.normalize(bad)


def test_fare_check_shows_flyvo_rules_and_hides_airline_copy(monkeypatch):
    tj = FakeTJ(REAL_SEARCH, REAL_REVIEW)
    store = setup(monkeypatch, tj)
    status, body = fare_api.run(store, q(price=12969.5), "k", "b", None, policies=pol(flightNumbers=["IX435"]))
    assert status == 200 and body["status"] == "ok"
    c = {x["kind"]: x["items"] for x in body["review"]["rules"]}["CANCELLATION"]
    assert c == [dict(OURS[0], by="flyvo")] and body["review"]["rulesBy"] == "mixed"
    text = json.dumps(body)
    assert "_airlineRules" not in text and "_policyRule" not in text and "cancellation fee" not in text
    # the saved review is still TripJack's own
    _, plain = fare_api.run(store, q(price=12969.5), "k", "b", None)
    assert "rulesBy" not in plain["review"] and tj.reviews == 1
