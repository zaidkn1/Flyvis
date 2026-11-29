"""Adults, children and infants (29 Nov 2026). TripJack prices each passenger TYPE for ONE passenger of that type; the
party total is adults x adult fare + children x child fare + infants x infant fare. The fixtures are TripJack's own
replies from the UAT certification: DXB-BKK 17 Dec for 5 adults + 3 children + 2 infants, BOM-SIN for 2 + 2."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import booking_engine as be
import fare_api, fare_cache, markup, tripjack
from pax import Pax
from test_review import FakeTJ, setup

HERE = os.path.dirname(os.path.abspath(__file__))
SEARCH_5A3C2I = json.load(open(os.path.join(HERE, "sample_search_5a3c2i.json")))
REVIEW_5A3C2I = json.load(open(os.path.join(HERE, "sample_review_5a3c2i.json")))
REVIEW_2A2C = json.load(open(os.path.join(HERE, "sample_review_2a2c.json")))
SAMPLE_1A = json.load(open(os.path.join(HERE, "sample_search.json")))
FAMILY = Pax(5, 3, 2)
KEY = "FZ1335@2026-12-17T11:00"


# ---- the party itself ------------------------------------------------------------------------------------
def test_pax_ids_keep_the_old_form_for_adults_only():
    assert Pax.of(2).tag == "2A" and Pax.of(2).key == "2"
    assert Pax(2, 1, 1).tag == "2A1C1I" and Pax(2, 1, 1).key == "2A1C1I"
    assert fare_cache.cache_id("cok", "dxb", "2026-12-10", 2) == "COK-DXB_2026-12-10_2A"
    assert fare_cache.cache_id("cok", "dxb", "2026-12-10", Pax(2, 1, 0)) == "COK-DXB_2026-12-10_2A1C"
    assert fare_cache.review_id("COK", "DXB", "2026-12-10", 2, "K", "F", "30kg") == fare_cache.review_id("COK", "DXB", "2026-12-10", Pax(2), "K", "F", "30kg")
    assert fare_cache.review_id("COK", "DXB", "2026-12-10", 2, "K", "F", "30kg") != fare_cache.review_id("COK", "DXB", "2026-12-10", Pax(2, 1), "K", "F", "30kg")


def test_pax_rules():
    assert Pax(1).problem() is None and Pax(9).problem() is None and Pax(2, 1, 2).problem() is None
    assert "Adults must be between" in Pax(0).problem() and "Adults must be between" in Pax(10).problem()
    assert "at most 9" in Pax(5, 5).problem()                       # seats: adults + children
    assert "Each infant needs an adult" in Pax(1, 0, 2).problem()
    assert Pax(5, 3, 2).seats == 8 and Pax(5, 3, 2).total == 10
    assert Pax(2, 1, 1).info() == {"ADULT": "2", "CHILD": "1", "INFANT": "1"}


def test_search_asks_tripjack_for_every_passenger_type():
    seen = {}

    class Resp:
        status_code = 200
        def json(self): return {"status": {"success": True}, "searchResult": {"tripInfos": {}}}

    class Sess:
        def post(self, url, json=None, **k):
            seen.update(json["searchQuery"]["paxInfo"]); return Resp()

    tripjack.search("k", "DXB", "BKK", "2026-12-17", FAMILY, session=Sess())
    assert seen == {"ADULT": "5", "CHILD": "3", "INFANT": "2"}
    tripjack.search("k", "DXB", "BKK", "2026-12-17", 2, session=Sess())          # a plain number still means adults
    assert seen == {"ADULT": "2", "CHILD": "0", "INFANT": "0"}


# ---- prices -----------------------------------------------------------------------------------------------
def test_real_family_search_total_matches_tripjacks_own_total():
    flights = tripjack.parse_offers(SEARCH_5A3C2I, FAMILY)
    fz = next(f for f in flights if f["key"] == KEY)
    fare = fz["fares"][0]
    assert fare["perAdult"] == 45585.5 and fare["perChild"] == 45585.5 and fare["perInfant"] == 4233.5
    assert fare["total"] == 5 * 45585.5 + 3 * 45585.5 + 2 * 4233.5 == 373151.0
    assert fare["total"] == REVIEW_5A3C2I["totalPriceInfo"]["totalFareDetail"]["fC"]["TF"]       # search and review agree
    assert fare["party"] == {"adults": 5, "children": 3, "infants": 2}
    assert fare["base"] == 5 * 37430 + 3 * 37430 + 2 * 2280


def test_several_adults_are_multiplied_not_divided():
    one = tripjack.parse_offers(SAMPLE_1A, 1)
    three = tripjack.parse_offers(SAMPLE_1A, 3)
    for a, b in zip(one, three):
        assert b["fare"]["perAdult"] == a["fare"]["perAdult"]              # the price shown per adult doesn't change
        assert b["fare"]["total"] == round(3 * a["fare"]["total"], 2)       # the party pays three times
        assert b["fare"]["perChild"] is None and b["fare"]["perInfant"] is None


def test_a_party_with_a_type_tripjack_didnt_price_is_dropped_not_guessed():
    only_adult_fares = json.loads(json.dumps(SEARCH_5A3C2I))
    for trip in only_adult_fares["searchResult"]["tripInfos"]["ONWARD"]:
        for p in trip["totalPriceList"]:
            p["fd"].pop("INFANT", None)
    assert tripjack.parse_offers(only_adult_fares, FAMILY) == []
    assert tripjack.parse_offers(only_adult_fares, Pax(5, 3, 0))               # without infants it can be priced


def test_review_total_is_tripjacks_party_total():
    r = tripjack.parse_review(REVIEW_5A3C2I, FAMILY)["fare"]
    assert r["total"] == 373151.0 and r["perAdult"] == 45585.5 and r["perChild"] == 45585.5 and r["perInfant"] == 4233.5
    assert r["party"] == {"adults": 5, "children": 3, "infants": 2}
    r2 = tripjack.parse_review(REVIEW_2A2C, Pax(2, 2))["fare"]
    assert r2["total"] == 44498.0 and r2["perAdult"] == 11124.5 and r2["perInfant"] is None
    # the total no longer depends on the count passed in: TripJack's own number is used
    assert tripjack.parse_review(REVIEW_2A2C)["fare"]["total"] == 44498.0


# ---- markup: per traveller with a seat, none on infants ----------------------------------------------------
def test_markup_is_per_adult_and_child_not_per_infant():
    flights = tripjack.parse_offers(SEARCH_5A3C2I, FAMILY)
    rules = markup.clean_rules([{"type": "fixed", "value": 500}])
    out = markup.apply_to_flights(flights, rules, "DXB", "BKK", "2026-12-17", FAMILY)
    fare = next(f for f in out if f["key"] == KEY)["fares"][0]
    assert fare["total"] == 373151.0 + 500 * 8                                  # 5 adults + 3 children
    assert fare["perAdult"] == 46085.5 and fare["perChild"] == 46085.5 and fare["perInfant"] == 4233.5
    assert fare["_markup"]["travellers"] == 8 and fare["_markup"]["perTraveller"] == 500
    assert next(f for f in out if f["key"] == KEY)["fare"]["perChild"] == 46085.5     # the top-level fare carries the types too


# ---- the website's request -------------------------------------------------------------------------------
def test_request_checks_children_and_infants():
    from datetime import date, timedelta
    args = {"from": "DXB", "to": "BKK", "date": (date.today() + timedelta(days=30)).isoformat()}
    assert fare_api.validate({**args, "adults": "2", "children": "1", "infants": "1"})[0]["pax"] == Pax(2, 1, 1)
    assert fare_api.validate(args)[0]["pax"] == Pax(1)
    assert fare_api.validate({**args, "adults": "10"})[1] == "Adults must be between 1 and 9."
    assert "Each infant" in fare_api.validate({**args, "adults": "1", "infants": "2"})[1]
    assert "at most 9" in fare_api.validate({**args, "adults": "5", "children": "5"})[1]
    assert "numbers" in fare_api.validate({**args, "children": "x"})[1]


def test_list_for_a_family_is_searched_cached_and_priced_as_a_family(monkeypatch):
    store = fare_cache.MemoryStore()
    asked = []
    monkeypatch.setattr(tripjack, "search", lambda key, o, d, day, pax, **k: asked.append(pax) or SEARCH_5A3C2I)
    q = {"origin": "DXB", "destination": "BKK", "date": "2026-12-17", "adults": 5, "children": 3, "infants": 2, "mode": "list"}
    status, body = fare_api.run(store, q, "k", "b", None)
    assert status == 200 and asked == [FAMILY]
    assert (body["adults"], body["children"], body["infants"]) == (5, 3, 2)
    fz = next(f for f in body["flights"] if f["key"] == KEY)
    assert fz["fare"]["total"] == 373151.0 and fz["fare"]["perInfant"] == 4233.5
    assert store.get("DXB-BKK_2026-12-17_5A3C2I")["status"] == "ready"           # its own saved copy, not the 5-adult one
    assert store.get("DXB-BKK_2026-12-17_5A") is None
    fare_api.run(store, q, "k", "b", None)
    assert len(asked) == 1                                                        # the second request used the saved fares


def test_review_quote_for_a_family_has_the_party_total_and_markup_on_seats(monkeypatch):
    tj = FakeTJ(SEARCH_5A3C2I, REVIEW_5A3C2I)
    store = fare_cache.MemoryStore()
    monkeypatch.setattr(tripjack, "search", tj.search)
    monkeypatch.setattr(tripjack, "review", tj.review)
    rules = markup.clean_rules([{"type": "fixed", "value": 500}])
    base = {"origin": "DXB", "destination": "BKK", "date": "2026-12-17", "adults": 5, "children": 3, "infants": 2}
    fare_api.run(store, {**base, "mode": "list"}, "k", "b", None, rules=rules)
    fare = next(f for f in fare_api.run(store, {**base, "mode": "list"}, "k", "b", None, rules=rules)[1]["flights"] if f["key"] == KEY)["fares"][0]
    status, body = fare_api.run(store, {**base, "mode": "review", "key": KEY, "fare": fare["index"], "kg": 0, "price": fare["perAdult"],
                                        "fareName": fare["fareName"]}, "k", "b", None, rules=rules)
    assert status == 200 and body["status"] == "ok" and body["priceChanged"] is False
    quote = store.get_quote(body["quoteId"])
    assert quote["costTotal"] == 373151.0 and quote["markupTotal"] == 4000 and quote["priceTotal"] == 377151.0
    assert (quote["adults"], quote["children"], quote["infants"], quote["party"]) == (5, 3, 2, 10)
    # each type's own price is kept, so the price lock can check it: children carry the markup, infants don't
    assert quote["pricePerChild"] == quote["costPerChild"] + 500 and quote["pricePerInfant"] == quote["costPerInfant"]
    assert quote["costPerInfant"] < quote["costPerAdult"]


# ---- the booking engine ----------------------------------------------------------------------------------
def test_booking_party_comes_from_each_travellers_type():
    pl = [{"type": "ADULT"}, {"type": "adult"}, {"type": "CHILD"}, {"type": "INFANT"}]
    assert be.pax_of({"passengerList": pl, "paxCount": 4}) == Pax(2, 1, 1)
    assert be.pax_of({"passengerList": [{}, {}], "paxCount": 2}) == Pax(2)           # no type = adult
    assert be.pax_of({"passengerList": [{"type": "CHILD"}], "paxCount": 3}) == Pax(2, 1)   # details missing for 2: counted as adults
    assert be.pax_of({"paxCount": 3}) == Pax(3)
    assert be.party_size({"passengerList": pl, "paxCount": 4}) == 4


def test_infants_dont_need_a_seat_when_judging_low_seats():
    obs = be.Observation(at=0, found=True, price=1, fare_name="F", seats=6, seats_by_class={"F": 6}, fare_classes=3)
    two_seats = be.warning_signs(obs, [], 2)
    seven = be.warning_signs(obs, [], 7)
    assert not any("seat(s) left" in w for w in two_seats)
    assert any("seat(s) left" in w for w in seven)                                    # 6 left is fewer than 7 + 1


def test_children_and_infants_need_a_date_of_birth_even_at_home():
    b = {"passengerList": [{"type": "ADULT", "firstName": "Asha", "lastName": "Rao"},
                           {"type": "CHILD", "firstName": "Ravi", "lastName": "Rao"},
                           {"type": "INFANT", "firstName": "Mira", "lastName": "Rao", "dob": "2026-01-05"}]}
    rows, problems = be.travellers_for_tripjack(b, international=False)
    assert [r["pt"] for r in rows] == ["ADULT", "CHILD", "INFANT"]
    assert problems == ["Traveller 2: date of birth missing (TripJack needs it for every child and infant)"]
