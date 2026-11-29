"""Challenger C advice for the booking engine: record only, never acts.

Trained by flight_ml_collector/challengers/wait_policy_study.py on Google's daily route-cheapest price histories
(departures 5-20 Nov 2026). Question: Flyvo has the customer's fare L days before departure (L = 15-60); does
waiting (book on a 3% drop or a 5% rise, else at 14 days before departure) beat booking now? The model predicts the
gain as a share of the fare; it advises WAIT above 2%.

The price series is Google's daily cheapest fare for the route + date, uploaded from the Mac (google_history.py, what
the model was trained on), or else the cheapest fare per adult our own TripJack searches saw each day (Firestore
fare_history). Features are calculated exactly as in the study; with fewer than 7 days of prices in the two weeks before
today, the advice is NO_SIGNAL rather than a guess.

Bad prices (Zaid, 11 Nov 2026; `clean_lows`, the same rules as the study): a one-day glitch that bounces straight back
is dropped (e.g. every Doha route ~70% cheaper on 3 Nov only); a day-to-day jump of more than 2.5x up or down in the last
two weeks (Google's "cheapest on the route" switching to a different flight, e.g. Dhaka-Kolkata ₹8k -> ₹49k -> ₹9k), or
today's price far from the last week's, gives NO_SIGNAL until it is confirmed.

To update the model: re-run the study on the Mac, then copy challengers/artifacts/challenger_c_wait_model.joblib
and .json into functions_py/models/ (scikit-learn must match requirements.txt).
"""
from __future__ import annotations

import json
import math
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Dict, Optional

MODEL_DIR = Path(__file__).resolve().parent / "models"
MODEL_FILE = MODEL_DIR / "challenger_c_wait_model.joblib"
META_FILE = MODEL_DIR / "challenger_c_wait_model.json"
GROUPS = {"India-Gulf": 0, "Gulf-Gulf": 1, "Domestic": 2, "Other intl": 3}
GULF = {"DXB", "SHJ", "AUH", "DOH", "MCT", "BAH", "KWI", "RUH", "JED", "DMM"}
INDIA = {"COK", "CCJ", "TRV", "CNN", "IXE", "DEL", "BOM", "HYD", "MAA", "BLR", "TRZ", "LKO", "AMD", "CCU", "GOI", "JAI", "PNQ",
         "IXC", "PAT", "GAU", "BBI", "VNS", "IXB", "IXR", "IDR", "SXR", "GOX", "IXM", "VTZ", "NAG", "IXJ"}
MIN_LEAD, MAX_LEAD, MIN_POINTS = 15, 60, 7
SPIKE_LOW, SPIKE_HIGH = 0.5, 2.0          # a day this far from the week before it ...
BACK_LOW, BACK_HIGH = 0.67, 1.5           # ... and the next day back near the week's level = a one-day glitch, dropped
JUMP = 2.5                                # day-to-day move beyond x2.5 (or below 1/2.5) in the last 15 days = unreliable
TODAY_LOW, TODAY_HIGH = 0.4, 2.5          # today's price this far from the last week's = wait for tomorrow to confirm

_model = None
_meta: Optional[Dict[str, Any]] = None


def _load():
    global _model, _meta
    if _model is None:
        import joblib  # scikit-learn model; loaded once per server instance
        _model = joblib.load(MODEL_FILE)
        _meta = json.loads(META_FILE.read_text()) if META_FILE.exists() else {}
    return _model, _meta


def group(origin: str, destination: str) -> str:
    a, b = origin.upper(), destination.upper()
    if (a in INDIA and b in GULF) or (a in GULF and b in INDIA):
        return "India-Gulf"
    if a in GULF and b in GULF:
        return "Gulf-Gulf"
    if a in INDIA and b in INDIA:
        return "Domestic"
    return "Other intl"


def _median(xs):
    xs = sorted(xs)
    n = len(xs)
    return (xs[n // 2] if n % 2 else (xs[n // 2 - 1] + xs[n // 2]) / 2) if n else None


def clean_lows(lows: Dict[str, float], today: date) -> (Dict[str, float], str):
    """Prices up to today with one-day glitches removed, and a reason if the recent history can't be trusted ('' = fine).
    Uses only prices up to today, so the study (wait_policy_study.py, same function) learns exactly what the engine sees."""
    pts = []
    for d, p in (lows or {}).items():
        try:
            day, price = date.fromisoformat(str(d)[:10]), float(p)
        except (TypeError, ValueError):
            continue
        if day <= today and math.isfinite(price) and price > 0:
            pts.append((day, price))
    pts.sort()
    by_day = dict(pts)

    def week_before(day):
        prev = [by_day[day - timedelta(days=k)] for k in range(1, 8) if day - timedelta(days=k) in by_day]
        return _median(prev) if len(prev) >= 3 else None

    keep = dict(by_day)
    for i, (day, price) in enumerate(pts[:-1]):          # the latest price has no next day yet: checked below
        med = week_before(day)
        nxt = pts[i + 1]
        if med and (nxt[0] - day).days <= 3 and not (SPIKE_LOW <= price / med <= SPIKE_HIGH) \
                and BACK_LOW <= nxt[1] / med <= BACK_HIGH:
            keep.pop(day, None)
    if not pts:
        return {}, ""
    last_day, last = pts[-1]
    med = week_before(last_day)
    out = {d.isoformat(): p for d, p in sorted(keep.items())}
    if med and not (TODAY_LOW <= last / med <= TODAY_HIGH):
        return out, (f"The latest price (₹{last:,.0f}) is far from the week before (₹{med:,.0f}): "
                      "waiting for another day's price to confirm it")
    recent = [(d, p) for d, p in sorted(keep.items()) if d >= today - timedelta(days=15)]
    for (d0, p0), (d1, p1) in zip(recent, recent[1:]):
        if not (1 / JUMP <= p1 / p0 <= JUMP):
            return out, (f"The price history jumps from ₹{p0:,.0f} to ₹{p1:,.0f} between {d0:%d %b} and {d1:%d %b}, "
                          "probably a different flight: not used")
    return out, ""


def features(lows: Dict[str, float], origin: str, destination: str, travel_date: str, today: date) -> (Optional[list], str):
    dep = date.fromisoformat(travel_date)
    L = (dep - today).days
    if not (MIN_LEAD <= L <= MAX_LEAD):
        return None, f"{L} days to departure: the model only covers {MIN_LEAD}-{MAX_LEAD} days"
    lows, issue = clean_lows(lows, today)
    if issue:
        return None, issue
    by_lead = {}
    for d, p in (lows or {}).items():
        try:
            by_lead[(dep - date.fromisoformat(d)).days] = float(p)
        except (TypeError, ValueError):
            continue
    if not by_lead:
        return None, "No price history for this route and date yet"

    def at(lead):   # forward-fill up to 2 days, as in the study (a later lead = an earlier day)
        for k in (lead, lead + 1, lead + 2):
            if k in by_lead:
                return by_lead[k]
        return None

    pL = at(L)
    past = [by_lead[k] for k in range(L + 1, L + 15) if k in by_lead]
    if pL is None or len(past) < MIN_POINTS:
        return None, f"Not enough price history yet ({len(past)} of the {MIN_POINTS} days needed in the last two weeks)"
    mean = sum(past) / len(past)
    std = math.sqrt(sum((x - mean) ** 2 for x in past) / (len(past) - 1)) if len(past) > 1 else 0.0
    p7 = at(L + 7)
    row = [L, pL / mean, pL / min(past), pL / max(past), (pL / p7) if p7 else float("nan"), std / mean, math.log(pL),
           dep.weekday(), GROUPS[group(origin, destination)]]
    return row, ""


def advise(lows: Dict[str, float], origin: str, destination: str, travel_date: str, today: date) -> Dict[str, Any]:
    row, why = features(lows, origin, destination, travel_date, today)
    if row is None:
        return {"model": "challenger_c", "signal": "NO_SIGNAL", "reason": why}
    try:
        model, meta = _load()
        import warnings
        import numpy as np
        with warnings.catch_warnings():      # trained on a table with column names; a plain row is fine
            warnings.simplefilter("ignore", UserWarning)
            gain = float(model.predict(np.array([row], dtype=float))[0])
    except Exception as exc:  # a missing or incompatible model must never stop the engine
        return {"model": "challenger_c", "signal": "NO_SIGNAL", "reason": f"Model unavailable ({type(exc).__name__})"}
    hurdle = float((meta or {}).get("hurdle", 0.02))
    return {"model": "challenger_c", "signal": "WAIT" if gain > hurdle else "BOOK_NOW", "gainShare": round(gain, 4),
            "hurdle": hurdle, "routePrice": round(math.exp(row[6]), 2), "lead": row[0],
            "reason": f"Predicted gain from waiting {gain:+.1%} of the fare (waits above {hurdle:.0%})"}
