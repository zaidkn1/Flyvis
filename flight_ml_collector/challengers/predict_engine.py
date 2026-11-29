#!/usr/bin/env python3
"""
=============================================================================
Flyvis book-or-wait signal (Challenger B)
=============================================================================
Scores one route and departure date and returns BUY_NOW, WAIT or NO_SIGNAL.

Rules for anything shown to customers:
  * Never promise that a fare will drop, or by how much. The model's rupee estimate is
    unreliable (live checks: less accurate than guessing "no change"), so it is kept only in
    `internal` for the prediction log and must not be displayed.
  * There is no trustworthy confidence percentage. The old figure came from a hand-written
    formula, not a trained model, so it is no longer produced for customers.
  * With no earlier prices for this route and date, the answer is NO_SIGNAL, not a guess.

Inputs are calculated by live_features.compute_features, the same way as in training.
"""

import datetime as dt
import json
import math
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

try:
    from flight_ml_collector.challengers import live_features
except Exception:  # run from inside the folder
    import live_features  # type: ignore

ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"
LOCKOUT_LEAD_DAYS = 7          # inside a week of departure, always book now
DEFAULT_HURDLE_INR = 250.0     # internal threshold on the model's estimate

_REGRESSOR = None
_CALIBRATOR = None
_MANIFEST = None


def load_artifacts():
    global _REGRESSOR, _CALIBRATOR, _MANIFEST
    if _REGRESSOR is None:
        with open(ARTIFACTS_DIR / "manifest.json", "r") as f:
            _MANIFEST = json.load(f)
        _REGRESSOR = joblib.load(ARTIFACTS_DIR / _MANIFEST["architecture"]["primary"]["file"])
        _CALIBRATOR = joblib.load(ARTIFACTS_DIR / _MANIFEST["architecture"]["auxiliary_confidence"]["file"])
    return _REGRESSOR, _CALIBRATOR, _MANIFEST


CUSTOMER_TEXT = {
    "WAIT": {
        "headline": "This fare is running above its recent level",
        "detail": "Fares for this date have recently been lower than today's. They may ease, but that is never guaranteed and they can also rise.",
        "badge_text": "Above its recent level",
    },
    "BUY_NOW": {
        "headline": "This fare is in line with its recent level",
        "detail": "We don't see a sign that waiting would help for this date. Fares can still change either way.",
        "badge_text": "In line with recent fares",
    },
    "BUY_NOW_LOCKOUT": {
        "headline": "Departure is within a week",
        "detail": "Fares usually rise close to departure, so waiting is rarely worthwhile now.",
        "badge_text": "Departure within a week",
    },
    "NO_SIGNAL": {
        "headline": "Not enough fare history for this date yet",
        "detail": "We haven't tracked this route and date long enough to compare today's fare with its recent level.",
        "badge_text": "Not enough history yet",
    },
}


def _clean(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else v


def predict_flight_decision(
    origin: str,
    destination: str,
    departure_date: str,
    current_price: float = None,
    flight_offers: list = None,
    hurdle_threshold: float = DEFAULT_HURDLE_INR,
    conn=None,
    decision_time=None,
    other_dates_window=None,
) -> dict:
    """Book-or-wait signal for one route and date.

    conn: an open connection to fare_summary.sqlite (optional).
    decision_time: when the decision is made (defaults to now; the prediction log passes the
    search time so lead days and history are calculated as of that moment).
    """
    reg, cal, manifest = load_artifacts()
    origin, destination = origin.upper(), destination.upper()

    feats = live_features.compute_features(
        origin, destination, departure_date, current_price, flight_offers,
        decision_time=decision_time, conn=conn, other_dates_window=other_dates_window)
    lead = int(feats["calendar_lead_days"])
    cols = manifest["architecture"]["primary"]["active_features"]
    X = pd.DataFrame([{c: feats[c] for c in cols}])[cols]

    estimate = float(reg.predict(X)[0]) if not math.isnan(feats["current_price"]) else float("nan")

    # Legacy calibrated score kept for the prediction log only. It is not a trained
    # confidence for this model and is never shown to customers.
    ratio = feats.get("ratio_to_forward_60d_median")
    raw = np.clip(((ratio if ratio == ratio else 1.0) - 0.9) / 0.8, 0.0, 1.0)
    legacy_score = float(cal.predict([raw])[0])

    if lead <= LOCKOUT_LEAD_DAYS:
        action, key, reason = "BUY_NOW", "BUY_NOW_LOCKOUT", "Within a week of departure"
    elif not feats["has_history"] or math.isnan(estimate):
        action, key, reason = "NO_SIGNAL", "NO_SIGNAL", "No earlier prices for this route and date"
    elif estimate >= hurdle_threshold:
        action, key, reason = "WAIT", "WAIT", "Model estimate above internal threshold"
    else:
        action, key, reason = "BUY_NOW", "BUY_NOW", "Model estimate below internal threshold"

    text = CUSTOMER_TEXT[key]
    return {
        "status": "success",
        "model_version": manifest["version"],
        "flagship_model": manifest["production_flagship_model"],
        "route": f"{origin} -> {destination}",
        "departure_date": departure_date,
        "current_price": None if math.isnan(feats["current_price"]) else int(round(feats["current_price"])),
        "action": action,
        "lead_days": lead,
        "has_history": bool(feats["has_history"]),
        "headline": text["headline"],
        "detail": text["detail"],
        "badge_text": text["badge_text"],
        "reason": reason,
        # Internal only: never show these to customers (see module notes).
        "internal": {
            "estimate_inr": None if math.isnan(estimate) else round(estimate, 2),
            "hurdle_threshold_inr": hurdle_threshold,
            "legacy_calibrated_score": round(legacy_score, 4),
            "features": {k: _clean(v) for k, v in feats.items() if k != "has_history"},
        },
    }


def customer_view(pred: dict) -> dict:
    """The only fields the website may receive."""
    keep = ("status", "route", "departure_date", "action", "lead_days", "has_history", "headline", "detail", "badge_text")
    return {k: pred.get(k) for k in keep}


if __name__ == "__main__":
    d = (dt.date.today() + dt.timedelta(days=20)).isoformat()
    print(json.dumps(predict_flight_decision("DEL", "BOM", d, 6800.0), indent=2, default=str))
