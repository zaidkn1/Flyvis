import ast, json, os, sys
from datetime import date, datetime, timedelta, timezone
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import booking_runner
import fare_cache
import google_history as gh
import wait_model

HERE = os.path.dirname(os.path.abspath(__file__))
LOWS = json.load(open(os.path.join(HERE, "sample_cok_dxb_lows.json")))
IST = timezone(timedelta(hours=5, minutes=30))


def server_verdict_from_rows():
    """server.py's own `_verdict_from_rows`, loaded from the Mac's file if it sits next to functions_py."""
    path = os.path.join(HERE, "..", "..", "server.py")
    if not os.path.exists(path):
        return None
    tree = ast.parse(open(path).read())
    fn = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "_verdict_from_rows")
    ns = {}
    exec(compile(ast.Module([fn], []), "server.py", "exec"), ns)
    return ns["_verdict_from_rows"]


def store_with(deps):
    return gh.MemoryHistory({gh.history_id("COK", "DXB", d): doc for d, doc in deps.items()},
                            {"COK-DXB": {"days": {"2026-11-01": [15000, 3], "2026-11-02": [14800, 2], "2026-11-03": [15100, 1],
                                                  "2026-11-04": [15300, 4], "bad": [1, 1], "2026-11-05": ["x", 1]}}})


def test_daily_takes_cheapest_of_google_and_our_searches():
    doc = {"lows": {"2026-11-01": 15000, "2026-11-02": 14000, "nope": 1, "2026-11-03": -5},
           "searched": {"2026-11-02": [13800, 3], "2026-11-04": [16000, 2], "2026-11-05": [None, 1]}}
    assert gh.daily(doc) == {"2026-11-01": (15000.0, 1), "2026-11-02": (13800.0, 4), "2026-11-04": (16000.0, 2)}


def test_verdict_matches_server_py_rule():
    lows = {f"2026-10-{d:02d}": 15000 + d * 37 % 900 for d in range(1, 21)}
    store = store_with({"2026-12-10": {"lows": lows}})
    got = gh.verdict(store, "COK", "DXB", "2026-12-10", "15200")
    assert got["status"] == "ok" and got["windowDays"] == 3 and got["days"] == 20 and got["source"] == "google_history"
    original = server_verdict_from_rows()
    if original:
        rows = [(d, float(p), 1) for d, p in sorted(lows.items())]
        expected = original(rows, 3, 15200.0, "2026-12-10", "COK", "DXB")
        assert {k: v for k, v in got.items() if k != "source"} == expected


def test_verdict_widens_to_seven_days_and_needs_seven_days_of_prices():
    few = {"lows": {"2026-10-01": 15000, "2026-10-02": 15100}}
    store = store_with({"2026-12-10": few, "2026-12-15": {"lows": {f"2026-10-{d:02d}": 14000 + d for d in range(3, 12)}}})
    got = gh.verdict(store, "COK", "DXB", "2026-12-10", 14500)
    assert got["status"] == "ok" and got["windowDays"] == 7 and got["days"] == 11
    assert gh.verdict(store_with({"2026-12-10": few}), "COK", "DXB", "2026-12-10", 14500)["reason"] == "not_enough_history"
    for bad in (("CO", "DXB", "2026-12-10", 1), ("COK", "DXB", "10-12-2026", 1), ("COK", "DXB", "2026-12-10", "abc")):
        assert gh.verdict(store, *bad)["status"] == "unavailable"
    assert gh.verdict(store, "COK", "DXB", "2026-12-10", 0)["reason"] == "no_data"


def test_route_history_uses_the_date_then_the_route_and_adds_today():
    today = date(2026, 11, 10)
    dated = {"lows": {"2026-11-01": 15000, "2026-11-02": 14900, "2026-11-03": 15050, "2026-11-04": 15200}}
    r = gh.route_history(store_with({"2026-12-10": dated}), "cok", "dxb", "2026-12-10", "ix", "14999.6", today)
    assert r["route"] == "COK-DXB" and r["carrier"] == "IX" and r["source"] == "google_history"
    assert [d["date"] for d in r["days"]] == ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-10"]
    assert r["days"][-1] == {"date": "2026-11-10", "price": 14999, "observation_count": 1}
    # fewer than 4 days for this date -> the route across all dates (bad rows skipped)
    r = gh.route_history(store_with({"2026-12-10": {"lows": {"2026-11-01": 15000}}}), "COK", "DXB", "2026-12-10", "", "", today)
    assert [(d["date"], d["price"], d["observation_count"]) for d in r["days"]] == [
        ("2026-11-01", 15000, 3), ("2026-11-02", 14800, 2), ("2026-11-03", 15100, 1), ("2026-11-04", 15300, 4)]
    # invalid input: empty history, never an error; a silly current fare is ignored
    r = gh.route_history(store_with({}), "COK", "COK", "2026-12-10", "", "1e12", today)
    assert r["days"] == [] and r["status"] == "success"


def test_route_history_says_when_the_mac_should_fetch_fresh_history():
    """26 Nov 2026: a gap of more than 2 days, thin or missing history for a future date asks the Mac for a fresh copy."""
    today = date(2026, 11, 26)
    fresh = {"lows": {"2026-11-22": 15000, "2026-11-23": 14900, "2026-11-24": 15050, "2026-11-25": 15200}}
    r = gh.route_history(store_with({"2026-12-26": fresh}), "COK", "DXB", "2026-12-26", "", "18999", today)
    assert r["history_status"] == "fresh" and r["refresh"] is False and r["last_recorded"] == "2026-11-25"
    gap = {"lows": {"2026-11-11": 15000, "2026-11-12": 14900, "2026-11-13": 15050, "2026-11-14": 15200}}
    r = gh.route_history(store_with({"2026-12-26": gap}), "COK", "DXB", "2026-12-26", "", "18999", today)
    assert r["history_status"] == "stale" and r["refresh"] is True and r["last_recorded"] == "2026-11-14"
    assert r["days"][-1]["date"] == "2026-11-26"          # today's fare is still the last point
    r = gh.route_history(gh.MemoryHistory({}, {}), "COK", "DXB", "2026-12-26", "", "", today)
    assert r["history_status"] == "none" and r["refresh"] is True and r["days"] == []
    # past dates, dates too far ahead and bad input never ask
    assert gh.route_history(store_with({}), "COK", "DXB", "2026-11-20", "", "", today)["refresh"] is False
    assert gh.route_history(store_with({}), "COK", "DXB", "2027-12-20", "", "", today)["refresh"] is False
    assert gh.route_history(store_with({}), "COK", "COK", "2026-12-26", "", "", today)["refresh"] is False
    assert gh.needs_refresh("2026-12-26", "2026-11-24", 10, today) is False   # 2 days old is still fresh
    assert gh.needs_refresh("2026-12-26", "2026-11-23", 10, today) is True


def test_model_lows_are_googles_series_only():
    store = store_with({"2026-11-15": {"lows": LOWS["lows"], "searched": {"2026-10-01": [1000, 5]}}})
    assert gh.model_lows(store, "COK", "DXB", "2026-11-15") == {d: float(p) for d, p in LOWS["lows"].items()}
    assert gh.model_lows(store, "COK", "DXB", "2026-11-16") == {}


def runner(google):
    return booking_runner.Runner(bookings=None, fares=fare_cache.MemoryStore(), api_key="k", base_url="u", google=google)


def test_wait_model_falls_back_to_google_when_tripjack_history_is_short():
    today = date(2026, 10, 20)
    now = datetime(2026, 10, 20, 9, 0, tzinfo=IST).timestamp()
    b = {"origin": "COK", "destination": "DXB", "travelDate": "2026-11-15"}
    expected = wait_model.advise(LOWS["lows"], "COK", "DXB", "2026-11-15", today)
    assert expected["signal"] != "NO_SIGNAL", expected
    adv = runner(store_with({"2026-11-15": {"lows": LOWS["lows"]}}))._model_advice(b, now)
    assert adv["priceSource"] == "google" and adv["signal"] == expected["signal"] and adv["gainShare"] == expected["gainShare"]
    # no Google history either -> still NO_SIGNAL from TripJack (with Google's reason), and nothing breaks without a Google store
    adv = runner(store_with({}))._model_advice(b, now)
    assert {k: v for k, v in adv.items() if k != "googleReason"} == {**wait_model.advise({}, "COK", "DXB", "2026-11-15", today),
                                                                      "priceSource": "tripjack"}
    assert adv["googleReason"]
    assert runner(None)._model_advice(b, now)["priceSource"] == "tripjack"


def test_google_history_comes_first_and_tripjack_is_the_fallback():
    # Zaid, 11 Nov 2026: Google first (what the model was trained on), TripJack only when Google gives no signal
    now = datetime(2026, 10, 20, 9, 0, tzinfo=IST).timestamp()
    b = {"origin": "COK", "destination": "DXB", "travelDate": "2026-11-15"}
    r = runner(store_with({"2026-11-15": {"lows": {d: p * 2 for d, p in LOWS["lows"].items()}}}))
    for d, p in LOWS["lows"].items():
        r.fares.history.setdefault(fare_cache.history_id("COK", "DXB", "2026-11-15"), {})[d] = p
    assert r._model_advice(b, now)["priceSource"] == "google"
    r2 = runner(store_with({}))
    for d, p in LOWS["lows"].items():
        r2.fares.history.setdefault(fare_cache.history_id("COK", "DXB", "2026-11-15"), {})[d] = p
    adv = r2._model_advice(b, now)
    assert adv["priceSource"] == "tripjack" and adv["signal"] != "NO_SIGNAL"


class BrokenHistory:
    def departures(self, *a):
        raise RuntimeError("firestore down")


def test_a_broken_google_store_never_breaks_the_advice():
    now = datetime(2026, 10, 20, 9, 0, tzinfo=IST).timestamp()
    adv = runner(BrokenHistory())._model_advice({"origin": "COK", "destination": "DXB", "travelDate": "2026-11-15"}, now)
    assert adv["signal"] == "NO_SIGNAL" and adv["priceSource"] == "tripjack" and adv["googleError"] == "RuntimeError"


# ---- airline-level series (15 Nov 2026) -----------------------------------------------------------------------------

def airline_store(route_deps, airline_docs):
    s = store_with(route_deps)
    s.airlines = {gh.airline_history_id("COK", "DXB", "2026-11-15", a): doc for a, doc in airline_docs.items()}
    return s


BOOK = {"origin": "COK", "destination": "DXB", "travelDate": "2026-11-15", "lockedFare": {"flightNumbers": ["EK 512"]}}
NOW = datetime(2026, 10, 20, 9, 0, tzinfo=IST).timestamp()


def test_airline_of():
    assert gh.airline_of(["EK 512"]) == "EK" and gh.airline_of("6E1234") == "6E" and gh.airline_of(["G9 421", "G9 9"]) == "G9"
    assert gh.airline_of([]) is None and gh.airline_of(None) is None and gh.airline_of(["???"]) is None


def test_airline_lows_only_that_airlines_series():
    s = airline_store({}, {"EK": {"lows": {"2026-10-01": 100, "bad": 5, "2026-10-02": "x"}}})
    assert gh.airline_lows(s, "COK", "DXB", "2026-11-15", "EK") == {"2026-10-01": 100.0}
    assert gh.airline_lows(s, "COK", "DXB", "2026-11-15", "AI") == {}
    assert gh.airline_lows(s, "COK", "DXB", "2026-11-15", "") == {}
    assert gh.airline_lows(gh.MemoryHistory(), "COK", "DXB", "2026-11-15", "EK") == {}
    assert gh.airline_lows(object(), "COK", "DXB", "2026-11-15", "EK") == {}       # a store without airline support


def test_advice_order_airline_then_route_then_tripjack():
    expected = wait_model.advise(LOWS["lows"], "COK", "DXB", "2026-11-15", date(2026, 10, 20))
    assert expected["signal"] != "NO_SIGNAL"
    # 1. the airline's own series is used first
    s = airline_store({"2026-11-15": {"lows": {d: p * 2 for d, p in LOWS["lows"].items()}}}, {"EK": {"lows": LOWS["lows"]}})
    adv = runner(s)._model_advice(BOOK, NOW)
    assert adv["priceSource"] == "google_airline" and adv["airline"] == "EK" and adv["signal"] == expected["signal"]
    # 2. no series for this airline -> the route's Google series, with the reason noted
    s = airline_store({"2026-11-15": {"lows": LOWS["lows"]}}, {"AI": {"lows": LOWS["lows"]}})
    adv = runner(s)._model_advice(BOOK, NOW)
    assert adv["priceSource"] == "google" and adv["airlineReason"]
    # 3. nothing from Google -> TripJack, with both reasons
    r = runner(airline_store({}, {}))
    for d, p in LOWS["lows"].items():
        r.fares.history.setdefault(fare_cache.history_id("COK", "DXB", "2026-11-15"), {})[d] = p
    adv = r.advise = r._model_advice(BOOK, NOW)
    assert adv["priceSource"] == "tripjack" and adv["signal"] == expected["signal"]
    # 4. nothing anywhere -> NO_SIGNAL (the engine books now)
    adv = runner(airline_store({}, {}))._model_advice(BOOK, NOW)
    assert adv["signal"] == "NO_SIGNAL" and adv["priceSource"] == "tripjack" and adv["airlineReason"] and adv["googleReason"]


def test_no_airline_on_the_booking_behaves_as_before():
    s = airline_store({"2026-11-15": {"lows": LOWS["lows"]}}, {"EK": {"lows": LOWS["lows"]}})
    for b in ({"origin": "COK", "destination": "DXB", "travelDate": "2026-11-15"},
              {**BOOK, "lockedFare": {"flightNumbers": []}}, {**BOOK, "lockedFare": "bad"}):
        adv = runner(s)._model_advice(b, NOW)
        assert adv["priceSource"] == "google" and "airlineReason" not in adv


class BrokenAirline(gh.MemoryHistory):
    def airline_departure(self, *a):
        raise RuntimeError("firestore down")


def test_a_broken_airline_read_falls_through_to_the_route_series():
    s = BrokenAirline({gh.history_id("COK", "DXB", "2026-11-15"): {"lows": LOWS["lows"]}})
    adv = runner(s)._model_advice(BOOK, NOW)
    assert adv["priceSource"] == "google" and adv["airlineError"] == "RuntimeError"
