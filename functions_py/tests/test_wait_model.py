"""Challenger C advice: same features as the study, recorded by the engine, never changes what it does."""
import json, math, os, sys
from datetime import date, timedelta
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import fare_cache, wait_model

HERE = os.path.dirname(os.path.abspath(__file__))
LOWS = json.load(open(os.path.join(HERE, "sample_cok_dxb_lows.json")))      # Google daily lows, COK-DXB 15 Nov 2026
STUDY = json.load(open(os.path.join(HERE, "sample_cok_dxb_study.json")))    # the study's features + predictions for it
DEP = date(2026, 11, 15)


def test_features_and_predictions_match_the_study():
    for case in STUDY:
        today = DEP - timedelta(days=case["L"])
        row, why = wait_model.features(LOWS["lows"], "COK", "DXB", "2026-11-15", today)
        assert row is not None, why
        for a, b in zip(row, case["row"]):
            assert (math.isnan(a) and math.isnan(b)) or abs(a - b) < 1e-9
        adv = wait_model.advise(LOWS["lows"], "COK", "DXB", "2026-11-15", today)
        assert abs(adv["gainShare"] - round(case["pred"], 4)) < 1e-4
        assert adv["signal"] == ("WAIT" if case["pred"] > 0.02 else "BOOK_NOW")


def test_no_signal_without_enough_history():
    assert wait_model.advise({}, "COK", "DXB", "2026-12-20", date(2026, 11, 7))["signal"] == "NO_SIGNAL"
    few = {"2026-11-05": 15000, "2026-11-06": 15100, "2026-11-07": 15200}
    adv = wait_model.advise(few, "COK", "DXB", "2026-12-20", date(2026, 11, 7))
    assert adv["signal"] == "NO_SIGNAL" and "Not enough price history" in adv["reason"]
    adv = wait_model.advise(LOWS["lows"], "COK", "DXB", "2026-11-15", date(2026, 11, 7))     # 8 days out
    assert adv["signal"] == "NO_SIGNAL" and "only covers" in adv["reason"]


def test_daily_low_is_recorded_from_searches():
    store = fare_cache.MemoryStore()
    flights = [{"fare": {"perAdult": 15400.0}}, {"fare": {"perAdult": 14950.5}}]
    from datetime import datetime, timezone
    t = {"now": datetime(2026, 11, 7, 8, 0, tzinfo=timezone(timedelta(hours=5, minutes=30))).timestamp()}   # 8 am IST
    fare_cache.get_fares(store, "COK", "DXB", "2026-12-20", 1, lambda: flights, clock=lambda: t["now"])
    t["now"] += 7 * 3600   # 3 pm the same day, dearer: the day's low stays
    fare_cache.get_fares(store, "COK", "DXB", "2026-12-20", 1, lambda: [{"fare": {"perAdult": 16000.0}}],
                         max_age_s=0, clock=lambda: t["now"])
    lows = store.daily_lows("COK-DXB_2026-12-20")
    assert list(lows.values()) == [14950.5]
    t["now"] += 24 * 3600   # next day: a new entry
    fare_cache.get_fares(store, "COK", "DXB", "2026-12-20", 1, lambda: [{"fare": {"perAdult": 16000.0}}],
                         max_age_s=0, clock=lambda: t["now"])
    assert store.daily_lows("COK-DXB_2026-12-20") == {"2026-11-07": 14950.5, "2026-11-08": 16000.0}


def test_groups():
    assert wait_model.group("COK", "DXB") == "India-Gulf" and wait_model.group("DXB", "DOH") == "Gulf-Gulf"
    assert wait_model.group("DEL", "BOM") == "Domestic" and wait_model.group("DEL", "LHR") == "Other intl"


def test_fare_class_snapshot_from_a_real_search():
    import tripjack
    real = json.load(open(os.path.join(HERE, "sample_search_real.json")))
    flights = tripjack.parse_offers(real)
    store = fare_cache.MemoryStore()
    from datetime import datetime, timezone
    at = datetime(2026, 11, 7, 15, 10, tzinfo=timezone(timedelta(hours=5, minutes=30))).timestamp()
    fare_cache.get_fares(store, "COK", "DXB", "2026-12-06", 1, lambda: flights, clock=lambda: at)
    assert list(store.snapshots) == ["COK-DXB_2026-12-06_1A_20261107T15"]
    snap = store.snapshots["COK-DXB_2026-12-06_1A_20261107T15"]
    assert snap["leadDays"] == 29 and snap["day"] == "2026-11-07" and snap["flightCount"] == len(flights)
    ix = next(r for r in snap["flights"] if r["k"] == "IX435@2026-12-06T05:55")
    assert {"n": "NDC_Xpress Value", "p": 12969.5, "s": None, "kg": 60.0, "r": True} in ix["f"]
    text = json.dumps(snap, default=str)
    assert "_priceId" not in text and len(text) < 900_000           # Firestore document limit is 1 MB
    # reusing saved fares makes no new snapshot
    fare_cache.get_fares(store, "COK", "DXB", "2026-12-06", 1, lambda: flights, clock=lambda: at + 600)
    assert len(store.snapshots) == 1


def _daily(start, prices):
    d0 = date.fromisoformat(start)
    return {(d0 + timedelta(days=i)).isoformat(): p for i, p in enumerate(prices)}


def test_one_day_glitch_is_dropped():
    # every Doha route ~70% cheaper on 3 Nov only (Google, 2026): the glitch goes, the rest stays
    lows = _daily("2026-10-25", [14900, 15000, 14950, 15100, 15000, 14980, 15020, 14990, 15010, 4239, 15050, 15000, 14970])
    clean, issue = wait_model.clean_lows(lows, date(2026, 11, 6))
    assert issue == "" and "2026-11-03" not in clean and len(clean) == len(lows) - 1


def test_real_step_change_is_kept():
    # London-Mumbai 6 Nov 2026: +32% overnight and it stayed -> a real price, kept
    lows = _daily("2026-10-28", [54936, 51299, 55788, 54370, 54333, 54253, 54289, 54532, 54470, 72157, 72100, 72300])
    clean, issue = wait_model.clean_lows(lows, date(2026, 11, 8))
    assert issue == "" and clean["2026-11-06"] == 72157 and len(clean) == len(lows)


def test_unconfirmed_jump_today_gives_no_signal_until_confirmed():
    base = [15000 + 30 * i for i in range(20)]
    lows = _daily("2026-10-01", base + [45000])            # today x3: could be a glitch or a different flight
    clean, issue = wait_model.clean_lows(lows, date(2026, 10, 21))
    assert "latest price" in issue
    assert wait_model.advise(lows, "COK", "DXB", "2026-11-25", date(2026, 10, 21))["signal"] == "NO_SIGNAL"


def test_jump_in_the_last_two_weeks_gives_no_signal():
    # Dhaka-Kolkata Oct 2026: ~₹8k for weeks, then ~₹49k (Google's cheapest switched to another flight)
    lows = _daily("2026-09-20", [8100] * 18 + [49700] * 12)
    clean, issue = wait_model.clean_lows(lows, date(2026, 10, 19))
    assert "jumps from ₹8,100 to ₹49,700" in issue
    adv = wait_model.advise(lows, "DAC", "CCU", "2026-11-16", date(2026, 10, 19))
    assert adv["signal"] == "NO_SIGNAL" and "jumps" in adv["reason"]
    # once the jump is more than 15 days old the history is usable again
    later = _daily("2026-09-20", [8100] * 18 + [49700] * 40)
    assert wait_model.clean_lows(later, date(2026, 11, 15))[1] == ""
