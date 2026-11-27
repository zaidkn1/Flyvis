import importlib.util, sys, types
from pathlib import Path
_HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_HERE))
try:
    import flight_ml_collector  # noqa: F401
except ImportError:      # tests run from inside the folder
    _pkg = types.ModuleType("flight_ml_collector"); _pkg.__path__ = [str(_HERE)]
    sys.modules["flight_ml_collector"] = _pkg

import datetime as dt
import sqlite3
import sys
import types

import pytest

import google_airline_history as gah


def offer(code, fid, name=None):
    return {"carrier_code": code, "carrier_name": name or code, "canonical_flight_id": fid}


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    return gah.ensure(c)


def test_count_and_pick():
    offers = [offer("EK", f"EK{i}") for i in range(10)] + [offer("AI", f"AI{i}") for i in range(6)] + \
             [offer("IX", "IX1"), offer("6E", "6E1"), offer("UNKNOWN", "X"), offer("multi", "M1"), offer("", "E"), offer("EK", "EK0")]
    counts, names = gah.count_airlines(offers)
    assert counts["EK"] == 10 and counts["AI"] == 6 and "UNKNOWN" not in counts and "MULTI" not in counts and "multi" not in counts   # duplicate EK0 counted once
    assert gah.pick_airlines(counts) == ["EK", "AI"]            # 16 of 18 flights >= 80%
    many = {f"A{i}": 1 for i in range(12)}
    assert len(gah.pick_airlines(many)) == gah.MAX_AIRLINES      # capped
    assert gah.pick_airlines({}) == []


def test_route_airline_list_ages_out(conn):
    now = dt.datetime(2026, 11, 14, tzinfo=dt.timezone.utc)
    gah.save_route_airlines(conn, "COK-DXB", {"EK": 5, "AI": 4, "IX": 1}, {"EK": "Emirates"}, "t", now)
    assert gah.route_airlines_for(conn, "COK-DXB", now=now) == ["EK", "AI"]
    assert gah.route_airlines_for(conn, "COK-DXB", now=now + dt.timedelta(days=31)) is None
    assert gah.route_airlines_for(conn, "COK-DXB", max_age_days=None, now=now + dt.timedelta(days=400)) == ["EK", "AI"]
    assert gah.route_airlines_for(conn, "XXX-YYY") is None
    # a new save replaces the old list
    gah.save_route_airlines(conn, "COK-DXB", {"6E": 3}, {}, "t", now)
    assert gah.route_airlines_for(conn, "COK-DXB", now=now) == ["6E"]


def test_seed_from_flights(conn):
    rows = [("COK-DXB", "EK", "f1"), ("COK-DXB", "EK", "f2"), ("COK-DXB", "IX", "f3"), ("COK-DXB", "EK", "f1"),
            ("DEL-DXB", "AI", "g1"), ("DEL-DXB", "UNKNOWN", "g2"), ("DEL-DXB", "multi", "g3")]
    assert gah.seed_from_flights(conn, rows) == 2
    assert gah.route_airlines_for(conn, "COK-DXB") == ["EK", "IX"]
    assert gah.route_airlines_for(conn, "DEL-DXB") == ["AI"]


def test_rotation_covers_every_route_once():
    routes = [f"R{i:02d}-ABC" for i in range(90)]
    start = dt.date(2026, 11, 14)
    nights = [set(gah.tonight(routes, start + dt.timedelta(days=n))) for n in range(gah.GROUPS)]
    assert set().union(*nights) == set(routes)
    assert sum(len(n) for n in nights) == len(routes)            # no route twice
    assert all(10 <= len(n) <= 35 for n in nights)               # reasonably even
    assert gah.tonight(routes, start) == gah.tonight(routes, start + dt.timedelta(days=gah.GROUPS))   # repeats every GROUPS nights
    assert gah.route_group("COK-DXB") == gah.route_group("COK-DXB")


def test_airline_of():
    assert gah.airline_of(["EK 512"]) == "EK"
    assert gah.airline_of("EK512") == "EK"
    assert gah.airline_of(["6E 1234", "6E 99"]) == "6E"
    assert gah.airline_of(["G9 421"]) == "G9"
    assert gah.airline_of([]) is None and gah.airline_of(None) is None and gah.airline_of(["??"]) is None


def test_record_fresh_and_latest(conn):
    now = dt.datetime(2026, 11, 14, 12, tzinfo=dt.timezone.utc)
    ins = {"level_code": 3, "current_price": 100, "history": [["2026-11-13", 90.0], ["2026-11-14", 100.0]]}
    assert not gah.record(conn, "COK", "DXB", "2026-12-01", "EK", None, "t", now)
    assert gah.record(conn, "cok", "dxb", "2026-12-01", "ek", ins, "t", now)
    assert gah.is_fresh(conn, "COK", "DXB", "2026-12-01", "EK", now=now + dt.timedelta(hours=19))
    assert not gah.is_fresh(conn, "COK", "DXB", "2026-12-01", "EK", now=now + dt.timedelta(hours=21))
    assert not gah.is_fresh(conn, "COK", "DXB", "2026-12-01", "AI", now=now)        # another airline is not covered
    assert not gah.is_fresh(conn, "COK", "DXB", "2026-12-02", "EK", now=now)        # nor another date
    assert gah.latest_history(conn, "COK", "DXB", "2026-12-01", "EK") == ins["history"]
    assert gah.latest_history(conn, "COK", "DXB", "2026-12-01", "AI") is None


def test_attempts(conn):
    assert not gah.attempted(conn, "COK-DXB", "EK", "2026-12-01")
    gah.mark_attempt(conn, "COK-DXB", "EK", "2026-12-01", "saved")
    assert gah.attempted(conn, "COK-DXB", "EK", "2026-12-01")
    gah.mark_attempt(conn, "COK-DXB", "AI", "2026-12-01", "rate_limited")
    assert not gah.attempted(conn, "COK-DXB", "AI", "2026-12-01")    # a refused search is tried again


# ---- the nightly script --------------------------------------------------------------------------------------------

@pytest.fixture
def backfill(monkeypatch, tmp_path):
    import backfill_airline_history as bf
    from flight_ml_collector.challengers import live_features as lf
    db = tmp_path / "s.sqlite"
    monkeypatch.setattr(lf, "connect_summary", lambda *a, **k: (lambda c: (c.executescript(lf.SCHEMA), c)[1])(sqlite3.connect(db)))
    import google_guard
    monkeypatch.setattr(google_guard, "paused", lambda *a, **k: False)
    monkeypatch.setattr(bf.time, "sleep", lambda s: None)
    fake = types.ModuleType("primp"); fake.Client = lambda **k: object()
    monkeypatch.setitem(sys.modules, "primp", fake)
    return bf, db


def fake_search_factory(calls, route_offers, status="offers_returned"):
    def search(client, o, d, dep, airline=None):
        calls.append((f"{o}-{d}", dep, airline))
        ins = {"level_code": 3, "current_price": 1.0, "history": [["2026-11-13", 1.0]]} if status == "offers_returned" else None
        offers = route_offers if airline is None else [x for x in route_offers if x["carrier_code"] == airline]
        return {"status": status, "price_insights": ins, "offers": offers}
    return search


def test_first_night_finds_airlines_then_searches_them(backfill, monkeypatch):
    bf, db = backfill
    offers = [offer("EK", f"EK{i}") for i in range(8)] + [offer("AI", f"AI{i}") for i in range(2)] + [offer("IX", "IX0")]
    calls = []
    monkeypatch.setattr(bf.gah, "search", fake_search_factory(calls, offers))
    today = dt.date.today()
    dep = (today + dt.timedelta(days=bf.LEAD_DAYS)).isoformat()
    assert bf.main(["--routes", "COK-DXB", "--no-far", "--group", str(bf.gah.route_group("COK-DXB"))]) == 0
    assert calls[0] == ("COK-DXB", dep, None)                          # unfiltered first
    assert [c[2] for c in calls[1:]] == ["EK", "AI"]                    # 10 of 11 flights >= 80%
    c = sqlite3.connect(db)
    got = {r[0] for r in c.execute("select airline from airline_history")}
    assert got == {"ALL", "EK", "AI"}
    # running again the same night does nothing
    calls.clear()
    assert bf.main(["--routes", "COK-DXB", "--no-far", "--group", str(bf.gah.route_group("COK-DXB"))]) == 0
    assert calls == []


def test_far_search_runs_once_and_never_adds_airline_searches(backfill, monkeypatch):
    bf, db = backfill
    offers = [offer("EK", f"EK{i}") for i in range(8)] + [offer("AI", "AI0")]
    calls = []
    monkeypatch.setattr(bf.gah, "search", fake_search_factory(calls, offers))
    far_dep = (dt.date.today() + dt.timedelta(days=bf.FAR_LEAD_DAYS)).isoformat()
    g = str(bf.gah.route_group("COK-DXB"))
    assert bf.main(["--routes", "COK-DXB", "--group", g]) == 0
    assert [c for c in calls if c[1] == far_dep] == [("COK-DXB", far_dep, None)]
    calls.clear()
    assert bf.main(["--routes", "COK-DXB", "--group", g]) == 0
    assert calls == []                                              # everything, far date included, is done


def test_other_group_is_skipped(backfill, monkeypatch):
    bf, db = backfill
    calls = []
    monkeypatch.setattr(bf.gah, "search", fake_search_factory(calls, [offer("EK", "EK1")]))
    other = (bf.gah.route_group("COK-DXB") + 1) % 3
    bf.main(["--routes", "COK-DXB", "--group", str(other)])
    assert calls == []


def test_second_visit_uses_saved_list_and_cap(backfill, monkeypatch):
    bf, db = backfill
    c = bf.gah.ensure(sqlite3.connect(db))
    bf.gah.save_route_airlines(c, "COK-DXB", {"EK": 5, "AI": 5}, {}, "seed")
    calls = []
    monkeypatch.setattr(bf.gah, "search", fake_search_factory(calls, []))
    bf.main(["--routes", "COK-DXB", "--group", str(bf.gah.route_group("COK-DXB")), "--max", "1", "--no-far"])
    assert len(calls) == 1                                             # cap respected (the saved list is used, not re-found)


def test_refusals_pause_everyone_and_stop(backfill, monkeypatch, tmp_path):
    bf, db = backfill
    import google_guard
    paused = []
    monkeypatch.setattr(google_guard, "pause", lambda by, reason, *a, **k: paused.append(reason) or {})
    c = bf.gah.ensure(sqlite3.connect(db))
    routes = [r for r in (f"C{i:02d}-DXB" for i in range(60)) if bf.gah.route_group(r) == 0][:6]
    for r in routes:
        bf.gah.save_route_airlines(c, r, {"EK": 1}, {}, "seed")
    calls = []
    monkeypatch.setattr(bf.gah, "search", fake_search_factory(calls, [], status="rate_limited"))
    bf.main(["--routes", ",".join(routes), "--group", "0"])
    assert paused and len(calls) == 3                                    # stopped after 3 in a row
    c = sqlite3.connect(db)
    assert c.execute("select count(*) from airline_attempts where status='saved'").fetchone()[0] == 0


def test_plan_does_not_search(backfill, monkeypatch, capsys):
    bf, db = backfill
    monkeypatch.setattr(bf.gah, "search", lambda *a, **k: pytest.fail("searched in --plan"))
    bf.main(["--routes", "COK-DXB", "--group", str(bf.gah.route_group("COK-DXB")), "--plan"])
    assert "unfiltered" in capsys.readouterr().out


# ---- the booked-flight lookup ---------------------------------------------------------------------------------------

def test_booked_jobs_airline_first_and_skip_fresh(conn):
    import refresh_booked_history as rb
    from flight_ml_collector.challengers import live_features as lf
    conn.executescript(lf.SCHEMA)
    now = dt.datetime(2026, 11, 14, 12, tzinfo=dt.timezone.utc)
    flights = [("COK", "DXB", "2026-12-01", "EK"), ("COK", "DXB", "2026-12-01", "EK"),   # same flight booked twice
               ("COK", "DXB", "2026-12-01", "AI"), ("DEL", "BOM", "2026-12-05", None)]
    jobs = rb.plan_jobs(conn, flights, now=now)
    kinds = [j[0] for j in jobs]
    assert kinds == ["airline", "airline", "route", "route"]
    assert ("airline", "COK", "DXB", "2026-12-01", "EK") in jobs and len([j for j in jobs if j[4] == "EK"]) == 1
    assert ("route", "COK", "DXB", "2026-12-01", None) in jobs and ("route", "DEL", "BOM", "2026-12-05", None) in jobs
    # EK airline reading from 5 h ago -> skipped; route-level reading from 5 h ago -> skipped
    gah.record(conn, "COK", "DXB", "2026-12-01", "EK", {"history": [["2026-11-13", 1.0]]}, "t", now - dt.timedelta(hours=5))
    lf.record_insights("COK", "DXB", "2026-12-01", {"history": [["2026-11-13", 1.0]]}, observed_at=now - dt.timedelta(hours=5), summary_db=None) if False else \
        conn.execute("insert into google_insights values ('g1','COK','DXB','2026-12-01',?,3,1,1,1,1,'[]','t')", ((now - dt.timedelta(hours=5)).isoformat(),))
    jobs = rb.plan_jobs(conn, flights, now=now)
    assert [(j[0], j[4]) for j in jobs] == [("airline", "AI"), ("route", None)]          # only AI and the DEL-BOM route
    # a reading from 21 h ago is stale
    assert rb.plan_jobs(conn, flights, now=now + dt.timedelta(hours=16)) != []


def test_plan_always_includes_the_whole_route_search_and_the_known_airlines(conn):
    import backfill_airline_history as bah
    today = dt.date(2026, 11, 26)
    routes = ["COK-DXB"]
    g = gah.route_group("COK-DXB")
    now = dt.datetime.combine(today, dt.time(), dt.timezone.utc)
    gah.save_route_airlines(conn, "COK-DXB", {"EK": 5, "6E": 4, "IX": 1}, {}, "test", now)
    todo = bah.plan(conn, routes, today, group=g, far=None)
    dep = (today + dt.timedelta(days=bah.LEAD_DAYS)).isoformat()
    assert ("COK-DXB", None, dep) in todo                      # whole-route search even though the airlines are known
    assert {t[1] for t in todo if t[1]} == {"EK", "6E"}        # airlines covering 80%: EK 50%, 6E 40%
    for t in todo:                                             # after tonight's searches are marked done nothing is left
        gah.mark_attempt(conn, "COK-DXB", t[1] or gah.ALL, dep, "saved", now)
    assert bah.plan(conn, routes, today, group=g, far=None) == []


def test_plan_for_a_route_without_an_airline_list_is_only_the_whole_route_search(conn):
    import backfill_airline_history as bah
    today = dt.date(2026, 11, 26)
    todo = bah.plan(conn, ["TRZ-MCT"], today, group=gah.route_group("TRZ-MCT"), far=None)
    assert [t[1] for t in todo] == [None]
