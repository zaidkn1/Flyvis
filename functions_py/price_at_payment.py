"""Price at payment, and everything measured from it (words as in GLOSSARY.md).

The record is kept in the team-only document flight_bookings/{id}/team/money (admins and the server can read it;
customers never can), written once by the server when an admin confirms the payment (functions/price-at-payment.js):

    priceAtPayment = {costPaise, markupPaise, customerPricePaise, quoteId, recordedAt}

costPaise is TripJack's total for the whole party, without the Markup or the Smart Booking fee.
customerPricePaise is the Customer price (costPaise + markupPaise).

TripJack prices elsewhere in the Python code are rupees; everything this module returns is whole paise.
Rules agreed with Zaid (27 Nov 2026):
  - Price at payment unknown: the team decides. No automatic booking and no automatic credits.
  - The engine absorbs a Price rise of at most ₹3,000 or 15% of the Price at payment, whichever is smaller.
  - Stop-loss: a far-out or rule-mode booking stops waiting once the Price rise has used up the Markup.
The Node twin (functions/price-at-payment.js) is held to the same answers by tests/price_at_payment_cases.json.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Optional

MAX_RISE_RUPEES = 3000
MAX_RISE_PERCENT = 15

UNKNOWN = ("TripJack's price when the customer paid is unknown, so a price rise can't be measured. "
           "Book it by hand if the fare is right.")
NOW_UNKNOWN = "TripJack's price right now is unknown. Book it by hand if the fare is right."


def _whole(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def to_paise(rupees: Any) -> Optional[int]:
    """Rupees (a TripJack total) to whole paise; None when it isn't a number."""
    if isinstance(rupees, bool) or not isinstance(rupees, (int, float)):
        return None
    return int(round(float(rupees) * 100))


@dataclass(frozen=True)
class PriceAtPayment:
    cost_paise: int
    markup_paise: int
    customer_price_paise: int


def read(record: Any) -> Optional[PriceAtPayment]:
    """The booking's Price at payment, or None when it is unknown (missing, or not whole positive paise)."""
    if not isinstance(record, dict):
        return None
    cost, markup, customer = record.get("costPaise"), record.get("markupPaise"), record.get("customerPricePaise")
    if not (_whole(cost) and _whole(markup) and _whole(customer)) or cost <= 0 or markup < 0 or customer <= 0:
        return None
    return PriceAtPayment(cost, markup, customer)


def rise_limit_paise(pap: PriceAtPayment, settings: Optional[Dict[str, Any]] = None) -> int:
    """The biggest Price rise the engine may absorb on its own (system_settings/booking_engine maxRiseRupees /
    maxRisePercent; missing or invalid values use the defaults)."""
    s = settings or {}
    rupees, pct = s.get("maxRiseRupees"), s.get("maxRisePercent")
    if isinstance(rupees, bool) or not isinstance(rupees, (int, float)) or rupees < 0:
        rupees = MAX_RISE_RUPEES
    if isinstance(pct, bool) or not isinstance(pct, (int, float)) or not 0 <= pct <= 100:
        pct = MAX_RISE_PERCENT
    return min(int(round(rupees * 100)), int(pap.cost_paise * pct // 100))


def figures(pap: PriceAtPayment, total_paise: int) -> Dict[str, int]:
    """What booking at TripJack's total_paise means, in whole paise:
    priceRisePaise (negative = dropped), flyvisCoveredPaise (team figure), customerSavingPaise (what the customer is told:
    the Customer price today minus what they paid, so it never reveals the Markup) and flyvoResultPaise (team only)."""
    rise = total_paise - pap.cost_paise
    return {"priceRisePaise": rise, "flyvisCoveredPaise": max(0, rise), "customerSavingPaise": max(0, rise),
            "flyvoResultPaise": pap.customer_price_paise - total_paise}


def cap_reason(pap: Optional[PriceAtPayment], total: Any, settings: Optional[Dict[str, Any]] = None) -> Optional[str]:
    """Why the engine must not book at TripJack's total (rupees) on its own, for the team; None when it may."""
    if pap is None:
        return UNKNOWN
    now = to_paise(total)
    if now is None:
        return NOW_UNKNOWN
    rise, limit = now - pap.cost_paise, rise_limit_paise(pap, settings)
    if rise > limit:
        return (f"TripJack's price is up ₹{rise / 100:,.0f} since payment (₹{pap.cost_paise / 100:,.0f} → ₹{now / 100:,.0f}), "
                f"more than the ₹{limit / 100:,.0f} the engine may absorb on its own. Book it by hand if Flyvo should cover it, "
                f"or offer the customer the closest flight at no extra cost or a full refund.")
    return None


def stop_loss_reason(pap: PriceAtPayment, total: Any) -> Optional[str]:
    """Stop waiting once the Price rise has used up the booking's Markup (Zaid, 8 Nov 2026)."""
    now = to_paise(total)
    if now is None:
        return None
    rise = now - pap.cost_paise
    if rise > 0 and rise >= pap.markup_paise:
        return (f"Stop-loss: TripJack's price is up ₹{rise / 100:,.0f} since payment, using up the "
                f"₹{pap.markup_paise / 100:,.0f} markup: book now")
    return None
