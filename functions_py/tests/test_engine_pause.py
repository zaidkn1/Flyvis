"""Admin stop switches: the whole engine (settings.enabled) and one booking (engine.paused)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_booking_engine import FakeTJ, booking, runner, ts, ON
import booking_runner as br

NOW = ts("2026-10-10")


def test_paused_booking_is_not_searched_or_booked():
    docs = {"b1": booking(engine={"paused": True, "pausedBy": "zaid@x.com", "quote": {"ok": True, "costTotal": 12969.5, "markupTotal": 500, "priceTotal": 13469.5}})}
    tj = FakeTJ()
    r, _ = runner(docs, {**ON, "approvalsRequired": 0}, NOW, tj)
    out = r.run()
    assert tj.searches == 0 and tj.books == 0
    assert docs["b1"]["status"] == "Awaiting booking"
    assert any("paused by zaid@x.com" in l for l in out["log"])


def test_resumed_booking_is_booked_again():
    docs = {"b1": booking(engine={"paused": True, "quote": {"ok": True, "costTotal": 12969.5, "markupTotal": 500, "priceTotal": 13469.5}})}
    tj = FakeTJ()
    r, clock = runner(docs, {**ON, "approvalsRequired": 0}, NOW, tj)
    r.run()
    assert tj.books == 0
    docs["b1"]["engine"] = {**docs["b1"]["engine"], "paused": False}
    r.run()
    assert tj.books == 1


def test_pause_during_a_run_stops_the_book_call():
    """The admin clicks Pause after the run loaded its list but before the TripJack book call."""
    docs = {"b1": booking(engine={"quote": {"ok": True, "costTotal": 12969.5, "markupTotal": 500, "priceTotal": 13469.5}})}

    class PausingTJ(FakeTJ):
        def review(self, key, price_id, base_url=None):
            docs["b1"]["engine"] = {**docs["b1"].get("engine", {}), "paused": True}   # admin clicks Pause now
            return super().review(key, price_id, base_url)

    tj = PausingTJ()
    r, _ = runner(docs, {**ON, "approvalsRequired": 0}, NOW, tj)
    out = r.run()
    assert tj.books == 0
    assert docs["b1"]["status"] == "Awaiting booking"
    assert (docs["b1"].get("engine") or {}).get("state") != "booking"
    assert any("stopped by an admin" in l for l in out["log"])


def test_switching_the_engine_off_during_a_run_stops_the_book_call():
    docs = {"b1": booking(engine={"quote": {"ok": True, "costTotal": 12969.5, "markupTotal": 500, "priceTotal": 13469.5}})}
    store_holder = {}

    class OffTJ(FakeTJ):
        def review(self, key, price_id, base_url=None):
            store_holder["r"].bookings.cfg["enabled"] = False   # an admin hits "Stop all booking"
            return super().review(key, price_id, base_url)

    tj = OffTJ()
    r, _ = runner(docs, {**ON, "approvalsRequired": 0}, NOW, tj)
    store_holder["r"] = r
    r.run()
    assert tj.books == 0
    assert docs["b1"]["status"] == "Awaiting booking"


def test_engine_off_still_collects_the_pnr_of_a_ticket_already_placed():
    docs = {"b1": booking(engine={"state": "awaiting_pnr", "tripjackBookingId": "TJS100000000001", "bookedTotal": 12969.5,
                                  "bookedAtTs": NOW, "nextCheckAt": NOW - 1,
                                  "quote": {"ok": True, "costTotal": 12969.5, "markupTotal": 500, "priceTotal": 13469.5}})}
    tj = FakeTJ()
    r, _ = runner(docs, {"enabled": False}, NOW + 3600, tj)
    out = r.run()
    assert out["ran"] is False
    assert tj.searches == 0 and tj.books == 0 and tj.details == 1
    assert docs["b1"]["status"] == "Booked" and docs["b1"]["pnr"] == "QX7P2L"


def test_paused_booking_with_a_ticket_already_placed_still_gets_its_pnr():
    docs = {"b1": booking(engine={"paused": True, "state": "awaiting_pnr", "tripjackBookingId": "TJS100000000001", "bookedTotal": 12969.5,
                                  "bookedAtTs": NOW, "nextCheckAt": NOW - 1,
                                  "quote": {"ok": True, "costTotal": 12969.5, "markupTotal": 500, "priceTotal": 13469.5}})}
    tj = FakeTJ()
    r, _ = runner(docs, ON, NOW + 3600, tj)
    r.run()
    assert docs["b1"]["status"] == "Booked" and docs["b1"]["pnr"] == "QX7P2L"
