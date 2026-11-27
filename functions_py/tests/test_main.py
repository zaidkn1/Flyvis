import os, sys, json
from unittest import mock
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import pytest
pytest.importorskip("firebase_functions")
with mock.patch("firebase_admin.initialize_app"):
    import main
from datetime import datetime, timedelta


def d(n): return (datetime.now(main.IST).date() + timedelta(days=n)).isoformat()


def test_validate_good_and_bad():
    q, _ = main.validate({"from": "cok", "to": "DXB", "date": d(30)})
    assert q == {"origin": "COK", "destination": "DXB", "date": d(30), "adults": 1, "mode": "list"}
    for bad in ({"from": "COK", "to": "COK", "date": d(3)}, {"from": "CO", "to": "DXB", "date": d(3)},
                {"from": "COK", "to": "DXB", "date": d(-1)}, {"from": "COK", "to": "DXB", "date": d(400)},
                {"from": "COK", "to": "DXB", "date": "10-12-2026"}, {"from": "COK", "to": "DXB", "date": d(3), "adults": "12"},
                {"from": "COK", "to": "DXB", "date": d(3), "mode": "all"}):
        assert main.validate(bad)[0] is None
    # the 135-day horizon: the last day is fine, the next one is refused with a plain message
    assert main.validate({"from": "COK", "to": "DXB", "date": d(135)})[0] is not None
    q, msg = main.validate({"from": "COK", "to": "DXB", "date": d(136)})
    assert q is None and "135 days" in msg


def test_handler_end_to_end_with_fake_tripjack(monkeypatch):
    import fare_cache, tripjack
    from flask import Flask
    sample = json.load(open(os.path.join(os.path.dirname(__file__), "sample_search.json")))
    store = fare_cache.MemoryStore()
    calls = []
    monkeypatch.setattr(main.fare_cache, "FirestoreStore", lambda db: store)
    monkeypatch.setattr(main.firestore, "client", lambda: None)
    monkeypatch.setattr(main.tripjack, "search", lambda *a, **k: calls.append(a) or sample)
    monkeypatch.setenv("TRIPJACK_API_KEY", "test-key")
    app = Flask(__name__)
    for mode in ("list", "list", "price"):
        with app.test_request_context(f"/?from=COK&to=DXB&date={d(30)}&mode={mode}", headers={"Origin": "https://fly-s-8baec.web.app"}):
            from flask import request
            resp = main.fareSearch(request)
            body = json.loads(resp.get_data())
            assert resp.status_code == 200, body
            if mode == "list":
                assert [f["flightNumbers"][0] for f in body["flights"]] == ["AI 933", "6E 1475"]
                assert "_priceId" not in json.dumps(body) and "voiding" not in json.dumps(body)
                assert body["flights"][1]["baggage"]["checkin"]["kg"] == 0.0
            else:
                assert body["cheapest"] == 9800 and body["flightCount"] == 2
    assert len(calls) == 1            # three requests, one TripJack search


def test_history_endpoints_read_the_uploaded_google_history(monkeypatch):
    import google_history
    from flask import Flask, request
    lows = {(datetime(2026, 10, 1) + timedelta(days=i)).strftime("%Y-%m-%d"): 15000 + i * 10 for i in range(20)}
    mem = google_history.MemoryHistory({"COK-DXB_2026-12-10": {"lows": lows}})
    monkeypatch.setattr(main.google_history, "FirestoreHistory", lambda db: mem)
    monkeypatch.setattr(main.firestore, "client", lambda: None)
    app = Flask(__name__)
    with app.test_request_context("/?from=COK&to=DXB&date=2026-12-10&current=15050", headers={"Origin": "https://fly-s-8baec.web.app"}):
        resp = main.fareVerdict(request)
        body = json.loads(resp.get_data())
        assert resp.status_code == 200 and body["status"] == "ok" and body["days"] == 20
        assert "s-maxage" in resp.headers["Cache-Control"]
    with app.test_request_context("/?from=COK&to=DXB&date=2026-12-10&carrier=IX&current=15050"):
        body = json.loads(main.routePriceHistory(request).get_data())
        assert body["status"] == "success" and len(body["days"]) == 21 and body["days"][-1]["price"] == 15050

    class Broken:
        def departures(self, *a):
            raise RuntimeError("down")
        def route(self, *a):
            raise RuntimeError("down")
    monkeypatch.setattr(main.google_history, "FirestoreHistory", lambda db: Broken())
    with app.test_request_context("/?from=COK&to=DXB&date=2026-12-10&current=15050"):
        assert json.loads(main.fareVerdict(request).get_data()) == {"status": "unavailable", "reason": "error"}
        r = main.routePriceHistory(request)
        assert r.status_code == 200 and json.loads(r.get_data())["days"] == []
    with app.test_request_context("/?from=COK", method="POST"):
        assert main.fareVerdict(request).status_code == 405
