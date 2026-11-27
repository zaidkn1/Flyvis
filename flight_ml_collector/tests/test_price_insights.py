import unittest
from flight_ml_collector.live_google_collector import extract_price_insights


class PriceInsightsTest(unittest.TestCase):
    def test_reads_layout_seen_on_2026_11_03(self):
        block = [4, [None, 6688], [None, 5850], [None, -838], [None, 5300], [None, 7000], None, None, None, "Mumbai",
                 [[[1788393600000 + i * 86400000, 6900 - i] for i in range(61)]]]
        payload = [None] * 5 + [block]
        out = extract_price_insights(payload)
        self.assertEqual((out["typical_low"], out["typical_high"], out["current_price"]), (5300, 7000, 6688))
        self.assertEqual(len(out["history"]), 61)
        self.assertEqual(out["history"][0][0], "2026-09-03")

    def test_missing_or_changed_layout_returns_none(self):
        self.assertIsNone(extract_price_insights([None] * 4))
        self.assertIsNone(extract_price_insights([None] * 5 + ["unexpected"]))


if __name__ == "__main__":
    unittest.main()
