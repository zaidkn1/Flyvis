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
import json
import sqlite3

import google_airline_history as gah
import upload_google_history as up
from flight_ml_collector.challengers import live_features as lf


def make(tmp_path, with_airline=True):
    db = tmp_path / "s.sqlite"
    c = sqlite3.connect(db)
    c.executescript(lf.SCHEMA)
    if with_airline:
        gah.ensure(c)
    return db, c


def test_airline_docs_are_built_and_the_latest_reading_wins(tmp_path):
    db, c = make(tmp_path)
    t = dt.datetime(2026, 11, 10, tzinfo=dt.timezone.utc)
    gah.record(c, "COK", "DXB", "2026-12-01", "EK", {"history": [["2026-11-01", 100.0], ["2026-11-02", 110.0]]}, "t", t)
    gah.record(c, "COK", "DXB", "2026-12-01", "EK", {"history": [["2026-11-02", 120.0], ["2026-11-03", 130.0], ["bad", 1], ["2026-11-04", 0]]}, "t", t + dt.timedelta(days=1))
    gah.record(c, "COK", "DXB", "2026-12-01", "ALL", {"history": [["2026-11-01", 90.0]]}, "t", t)          # whole route: not uploaded
    gah.record(c, "COK", "DXB", "2026-12-01", "AI", {"history": [["2026-11-01", 95.0]]}, "t", t)
    gah.record(c, "COK", "DXB", "2031-01-01", "EK", {"history": [["2026-11-01", 95.0]]}, "t", t)          # too far ahead
    c.close()
    docs = up.build(db, today=dt.date(2026, 11, 14))
    ek = docs["google_history_airline/COK-DXB_2026-12-01_EK"]
    assert ek["lows"] == {"2026-11-01": 100.0, "2026-11-02": 120.0, "2026-11-03": 130.0}
    assert ek["airline"] == "EK" and ek["departure"] == "2026-12-01"
    assert docs["google_history_airline/COK-DXB_2026-12-01_AI"]["lows"] == {"2026-11-01": 95.0}
    assert not [k for k in docs if k.endswith("_ALL") or "2031" in k]


def test_upload_works_before_the_first_airline_backfill(tmp_path):
    db, c = make(tmp_path, with_airline=False)
    c.execute("insert into google_insights values ('g1','COK','DXB','2026-12-01','2026-11-10T00:00:00+00:00',3,1,1,1,1,?, 't')",
              (json.dumps([["2026-11-01", 100.0]]),))
    c.commit(); c.close()
    docs = up.build(db, today=dt.date(2026, 11, 14))
    assert list(docs) == ["google_history/COK-DXB_2026-12-01"]


def test_airline_docs_expire_30_days_after_departure(tmp_path, monkeypatch):
    import types, sys
    fb = types.ModuleType("firebase_admin"); fs = types.ModuleType("firebase_admin.firestore")
    fs.SERVER_TIMESTAMP = "ts"; fb.firestore = fs
    monkeypatch.setitem(sys.modules, "firebase_admin", fb); monkeypatch.setitem(sys.modules, "firebase_admin.firestore", fs)
    monkeypatch.setattr(up, "save_state", lambda s: None)
    written = {}

    class Col:
        def __init__(self, n): self.n = n
        def document(self, i): return (self.n, i)

    class Batch:
        def set(self, ref, data): written[ref] = data
        def commit(self): pass

    class DB:
        def collection(self, n): return Col(n)
        def batch(self): return Batch()

    docs = {"google_history_airline/COK-DXB_2026-12-01_EK": {"departure": "2026-12-01", "lows": {"2026-11-01": 1.0}}}
    up.upload(docs, list(docs), DB(), {}, log=lambda *a: None)
    data = written[("google_history_airline", "COK-DXB_2026-12-01_EK")]
    assert data["expireAt"].date() == dt.date(2026, 12, 31)
