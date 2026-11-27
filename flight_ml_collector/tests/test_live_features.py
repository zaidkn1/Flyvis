import datetime as dt
import math
import os
import sqlite3
import tempfile
import unittest
from pathlib import Path

from flight_ml_collector.challengers import live_features as lf

T = dt.datetime(2026, 11, 3, 12, 0, tzinfo=dt.timezone.utc)


class LiveFeaturesTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.conn = sqlite3.connect(os.path.join(self.dir, "s.sqlite"))
        self.conn.executescript(lf.SCHEMA)
        rows = [
            ("a", "DEL", "BOM", "2026-11-20", T - dt.timedelta(hours=36), 6000),
            ("b", "DEL", "BOM", "2026-11-20", T - dt.timedelta(hours=23), 6400),   # ~24h ago
            ("c", "DEL", "BOM", "2026-11-20", T - dt.timedelta(hours=11), 6200),
            ("d", "DEL", "BOM", "2026-11-20", T + dt.timedelta(hours=1), 9999),    # future: ignored
            ("e", "DEL", "BOM", "2026-11-15", T - dt.timedelta(minutes=5), 5000),  # earlier date, same sweep
            ("f", "DEL", "BOM", "2026-11-25", T - dt.timedelta(minutes=5), 8000),  # later date: ignored
        ]
        self.conn.executemany("INSERT INTO fare_searches VALUES (?,?,?,?,?,?,?,?)",
                              [(i, o, d, dep, t.isoformat(), p, 3, "test") for i, o, d, dep, t, p in rows])
        self.conn.commit()

    def test_history_matches_training_definitions(self):
        offers = [{"price": 6600, "code": "6E", "stopsCount": 0}, {"price": 7000, "code": "AI", "stopsCount": 1},
                  {"price": 3000, "code": "XX", "stopsCount": 2}]
        f = lf.compute_features("DEL", "BOM", "2026-11-20", offers=offers, decision_time=T, conn=self.conn,
                                other_dates_window=lf.SAME_SWEEP_WINDOW)
        self.assertEqual(f["current_price"], 6600)            # 2-stop fare excluded
        self.assertEqual(f["hist_n_prior_quotes"], 3)         # future search excluded
        self.assertAlmostEqual(f["hist_mean_60d"], 6200)
        self.assertEqual(f["delta_24h"], 6600 - 6400)
        self.assertEqual(f["n_other_forward_dates"], 1)       # only the earlier departure date
        self.assertAlmostEqual(f["ratio_to_forward_60d_median"], 6600 / 5000)
        self.assertEqual(f["is_weekend_dep"], 1.0)            # 20 Nov 2026 is a Friday
        self.assertEqual(f["n_distinct_carriers"], 2)
        self.assertTrue(f["has_history"])

    def test_missing_history_stays_blank(self):
        f = lf.compute_features("COK", "AUH", "2026-12-10", current_price=9000, decision_time=T, conn=self.conn)
        self.assertFalse(f["has_history"])
        for k in ("hist_min_60d", "hist_mean_60d", "hist_std_60d", "ratio_to_hist_mean", "delta_24h"):
            self.assertTrue(math.isnan(f[k]), k)

    def test_record_search_saves_cheapest_eligible(self):
        path = Path(self.dir) / "rec.sqlite"
        ok = lf.record_search("DEL", "DXB", "2026-12-01", [{"price": 15000, "stopsCount": 0},
                                                            {"price": 9000, "stopsCount": 2}], summary_db=path)
        self.assertTrue(ok)
        c = sqlite3.connect(path)
        self.assertEqual(c.execute("SELECT min_price, source FROM fare_searches").fetchone(), (15000.0, "customer_search"))


if __name__ == "__main__":
    unittest.main()
