"""Price at payment rules (price_at_payment.py), checked against the examples shared with the Node twin."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import booking_runner as br
import price_at_payment as pp

CASES = json.load(open(os.path.join(HERE, "..", "..", "tests", "price_at_payment_cases.json")))


def test_shared_read_cases():
    for c in CASES["read"]:
        assert (pp.read(c["record"]) is not None) == c["known"], c["name"]


def test_shared_figures_cases():
    for c in CASES["figures"]:
        assert pp.figures(pp.read(c["pricePaise"]), c["bookedPaise"]) == c["expect"], c["name"]


def test_rise_limit_is_the_smaller_of_rupees_and_percent():
    small, big = pp.read({"costPaise": 1200000, "markupPaise": 0, "customerPricePaise": 1200000}), \
        pp.read({"costPaise": 5000000, "markupPaise": 0, "customerPricePaise": 5000000})
    assert pp.rise_limit_paise(small) == 180000            # 15% of ₹12,000 is smaller
    assert pp.rise_limit_paise(big) == 300000              # ₹3,000 is smaller
    assert pp.rise_limit_paise(big, {"maxRiseRupees": 5000, "maxRisePercent": 25}) == 500000
    assert pp.rise_limit_paise(small, {"maxRiseRupees": 0}) == 0   # 0 = never absorb a rise
    for bad in ({"maxRiseRupees": -1}, {"maxRiseRupees": "3000"}, {"maxRiseRupees": True}, {"maxRisePercent": 150}, {"maxRisePercent": None}):
        assert pp.rise_limit_paise(big, bad) == 300000, bad   # invalid settings fall back to the defaults


def test_cap_reason_fails_closed():
    p = pp.read({"costPaise": 1000000, "markupPaise": 50000, "customerPricePaise": 1050000})
    assert pp.cap_reason(p, 11500) is None              # a rise of exactly the limit (15% = ₹1,500) is absorbed
    assert pp.cap_reason(p, 9000) is None               # a drop is fine
    assert "more than the ₹1,500" in pp.cap_reason(p, 11501)
    assert pp.cap_reason(None, 11000) == pp.UNKNOWN
    assert pp.cap_reason(p, None) == pp.NOW_UNKNOWN
    assert pp.cap_reason(p, True) == pp.NOW_UNKNOWN


def test_team_figures_never_land_on_the_customer_booking():
    public, engine, money = br.split_fields({
        "status": "Booked", "pnr": "AB12CD", "customerSavingPaise": 30000, "history": [],
        "engine": {"state": "booked", "pending": {"total": 1}},
        "priceAtPayment": {"costPaise": 1}, "bookedFarePaise": 1, "priceRisePaise": 1, "flyvisCoveredPaise": 1, "flyvoResultPaise": 1})
    assert set(public) == {"status", "pnr", "customerSavingPaise", "history"}
    assert engine == {"state": "booked", "pending": {"total": 1}}
    assert set(money) == {"priceAtPayment", "bookedFarePaise", "priceRisePaise", "flyvisCoveredPaise", "flyvoResultPaise"}
