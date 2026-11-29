#!/usr/bin/env python3
"""
Shared input calculation for the book-or-wait model (Challenger B).

One function, used by the website, by the prediction log and (later) by training, so the
model always sees inputs calculated the same way. It follows frozen_feature_pipeline.py:

  * Earlier prices: the cheapest fare (max 1 stop, INR) from every earlier search of the same
    route and departure date in the 60 days before the decision. Count/min/max/mean/std.
  * Price 24h ago: the search closest to 24h before the decision, within 6 hours, else blank.
  * Other dates: the latest cheapest fare for EARLIER departure dates of the same route
    (leaving within 60 days), seen in the last sweep window before the decision. Training only
    counted dates already searched earlier in the same sweep, and the collector searches dates
    in ascending order, so in practice those are earlier departure dates. Kept identical on
    purpose; change it here and in training together when the model is retrained.
  * Weekend departure: Friday or Sunday (as in training).
  * Anything unknown is left blank (NaN). The model was trained with blanks; it is never
    given made-up values.

Earlier prices are read from a small summary file (fare_summary.sqlite) with one row per
search, so a website request takes milliseconds instead of scanning 1.4M stored fares.
refresh_summary() keeps it up to date from live_quotes.sqlite; record_search() adds a
customer's own search.
"""
from __future__ import annotations

import datetime as dt
import math
import sqlite3
import statistics
import zoneinfo
from pathlib import Path
from typing import Iterable, Optional

ROOT = Path(__file__).resolve().parent.parent
MAIN_DB = ROOT / "live_quotes.sqlite"
SUMMARY_DB = ROOT / "fare_summary.sqlite"

HISTORY_DAYS = 60
LOOKBACK_TOLERANCE = dt.timedelta(hours=6)
OTHER_DATES_WINDOW = dt.timedelta(hours=13)   # website: the latest 12-hour sweep plus a margin
SAME_SWEEP_WINDOW = dt.timedelta(minutes=30)   # prediction log: same sweep only, exactly as in training
NAN = float("nan")

try:  # same airport time zones as training
    from flight_ml_collector.frozen_models.frozen_feature_pipeline import IATA_TIMEZONES
except Exception:  # pragma: no cover - fallback when run from inside the folder
    try:
        import sys
        sys.path.insert(0, str(ROOT / "frozen_models"))
        from frozen_feature_pipeline import IATA_TIMEZONES  # type: ignore
    except Exception:
        IATA_TIMEZONES = {}

SCHEMA = """
CREATE TABLE IF NOT EXISTS fare_searches (
    search_id      TEXT PRIMARY KEY,
    origin         TEXT NOT NULL,
    destination    TEXT NOT NULL,
    departure_date TEXT NOT NULL,     -- YYYY-MM-DD
    observed_at    TEXT NOT NULL,     -- ISO time in UTC
    min_price      REAL NOT NULL,     -- cheapest fare with at most 1 stop, INR
    n_offers       INTEGER,
    source         TEXT               -- collector campaign or 'customer_search'
);
CREATE INDEX IF NOT EXISTS idx_fs_route_date ON fare_searches(origin, destination, departure_date, observed_at);
CREATE INDEX IF NOT EXISTS idx_fs_route_time ON fare_searches(origin, destination, observed_at);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
-- Google's own price insights captured with each search (see live_google_collector.extract_price_insights).
-- The meaning of level_code and typical_price is inferred from the page, not documented by Google.
CREATE TABLE IF NOT EXISTS google_insights (
    search_id      TEXT PRIMARY KEY,
    origin         TEXT NOT NULL,
    destination    TEXT NOT NULL,
    departure_date TEXT NOT NULL,
    observed_at    TEXT NOT NULL,
    level_code     INTEGER,
    current_price  REAL,
    typical_price  REAL,
    typical_low    REAL,
    typical_high   REAL,
    history_json   TEXT,              -- [["YYYY-MM-DD", price], ...] about 60 days, daily
    source         TEXT
);
CREATE INDEX IF NOT EXISTS idx_gi_route_date ON google_insights(origin, destination, departure_date, observed_at);
"""


def _utc(value) -> dt.datetime:
    if isinstance(value, dt.datetime):
        return value if value.tzinfo else value.replace(tzinfo=dt.timezone.utc)
    s = str(value).replace("Z", "+00:00")
    d = dt.datetime.fromisoformat(s)
    return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)


def _iso(d: dt.datetime) -> str:
    return d.astimezone(dt.timezone.utc).isoformat()


def connect_summary(path: Path = SUMMARY_DB, readonly: bool = False) -> sqlite3.Connection:
    if readonly:
        return sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=5)
    conn = sqlite3.connect(str(path), timeout=30)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.executescript(SCHEMA)
    return conn


def refresh_summary(main_db: Path = MAIN_DB, summary_db: Path = SUMMARY_DB, full: bool = False) -> int:
    """Copies new searches from live_quotes.sqlite into the summary. Returns rows added."""
    out = connect_summary(summary_db)
    last = None if full else (out.execute("SELECT value FROM meta WHERE key='last_observed_at'").fetchone() or [None])[0]
    src = sqlite3.connect(f"file:{main_db}?mode=ro", uri=True, timeout=30)
    where = "AND s.completed_at > ?" if last else ""
    params = (last,) if last else ()
    rows = src.execute(f"""
        SELECT s.id, json_extract(o.normalized_json,'$.origin'), json_extract(o.normalized_json,'$.destination'),
               json_extract(o.normalized_json,'$.departure_date'), s.completed_at,
               MIN(o.total_amount), COUNT(*), s.campaign_id
        FROM searches s JOIN observations o ON o.search_id = s.id
        WHERE o.currency = 'INR' AND o.total_amount > 0
          AND COALESCE(json_extract(o.normalized_json,'$.stops'), 0) <= 1
          AND s.completed_at IS NOT NULL {where}
        GROUP BY s.id
    """, params).fetchall()
    src.close()
    rows = [r for r in rows if r[1] and r[2] and r[3]]
    out.executemany("INSERT OR IGNORE INTO fare_searches VALUES (?,?,?,?,?,?,?,?)", rows)
    newest = max((r[4] for r in rows), default=last)
    if newest:
        out.execute("INSERT OR REPLACE INTO meta VALUES ('last_observed_at', ?)", (newest,))
    out.commit()
    out.close()
    return len(rows)


def record_search(origin: str, destination: str, departure_date: str, offers: Iterable[dict],
                  observed_at: Optional[dt.datetime] = None, search_id: Optional[str] = None,
                  summary_db: Path = SUMMARY_DB, source: str = "customer_search") -> bool:
    """Saves a customer's search (cheapest fare with at most 1 stop) so history builds on the
    routes and dates people actually look at. Returns False if nothing usable was found."""
    prices = [p for p in (_offer_price(o) for o in offers or [] if _stops(o) <= 1) if p]
    if not prices:
        return False
    import uuid
    t = observed_at or dt.datetime.now(dt.timezone.utc)
    conn = connect_summary(summary_db)
    try:
        conn.execute("INSERT OR IGNORE INTO fare_searches VALUES (?,?,?,?,?,?,?,?)",
                     (search_id or f"cust-{uuid.uuid4()}", origin.upper(), destination.upper(), departure_date,
                      _iso(t), float(min(prices)), len(prices), source))
        conn.commit()
    finally:
        conn.close()
    return True


def record_insights(origin: str, destination: str, departure_date: str, insights: Optional[dict],
                    observed_at: Optional[dt.datetime] = None, search_id: Optional[str] = None,
                    source: str = "customer_search", summary_db: Path = SUMMARY_DB) -> bool:
    """Saves Google's price insights (typical range + ~60-day daily history) for one search."""
    if not insights:
        return False
    import json
    import uuid
    t = observed_at or dt.datetime.now(dt.timezone.utc)
    conn = connect_summary(summary_db)
    try:
        conn.execute("INSERT OR IGNORE INTO google_insights VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", (
            search_id or f"gi-{uuid.uuid4()}", origin.upper(), destination.upper(), departure_date, _iso(t),
            insights.get("level_code"), insights.get("current_price"), insights.get("typical_price"),
            insights.get("typical_low"), insights.get("typical_high"),
            json.dumps(insights.get("history") or []), source))
        conn.commit()
    finally:
        conn.close()
    return True


def _offer_price(o: dict) -> Optional[float]:
    for k in ("price", "basePrice", "total_amount"):
        try:
            v = float(o.get(k))
            if v > 0 and math.isfinite(v):
                return v
        except (TypeError, ValueError):
            continue
    return None


def _stops(o: dict) -> int:
    for k in ("stopsCount", "stops"):
        v = o.get(k)
        if isinstance(v, (int, float)):
            return int(v)
    return 0


def _carrier(o: dict) -> Optional[str]:
    return o.get("carrier_code") or o.get("code") or o.get("airlineCode") or o.get("carrier") or None


def lead_days(origin: str, departure_date: str, decision_time: dt.datetime) -> int:
    tz = IATA_TIMEZONES.get(origin.upper())
    try:
        local = decision_time.astimezone(zoneinfo.ZoneInfo(tz)).date() if tz else decision_time.astimezone(dt.timezone.utc).date()
    except Exception:
        local = decision_time.astimezone(dt.timezone.utc).date()
    return (dt.date.fromisoformat(departure_date) - local).days


def compute_features(origin: str, destination: str, departure_date: str, current_price: Optional[float] = None,
                     offers: Optional[list] = None, decision_time=None,
                     conn: Optional[sqlite3.Connection] = None,
                     other_dates_window: Optional[dt.timedelta] = None) -> dict:
    """Returns the model inputs plus 'has_history'. current_price defaults to the cheapest
    offer with at most 1 stop. Unknown values are NaN. other_dates_window defaults to the
    latest sweep (website); the prediction log passes SAME_SWEEP_WINDOW to match training."""
    window = other_dates_window or OTHER_DATES_WINDOW
    origin, destination = origin.upper(), destination.upper()
    t = _utc(decision_time) if decision_time is not None else dt.datetime.now(dt.timezone.utc)
    eligible = sorted(p for p in (_offer_price(o) for o in (offers or []) if _stops(o) <= 1) if p)
    if current_price is None:
        current_price = eligible[0] if eligible else NAN
    current_price = float(current_price)
    dep = dt.date.fromisoformat(departure_date)
    dow = dep.weekday()

    feats = {
        "current_price": current_price,
        "calendar_lead_days": float(lead_days(origin, departure_date, t)),
        "dep_day_of_week": float(dow),
        "is_weekend_dep": float(1 if dow in (4, 6) else 0),   # Friday or Sunday, as in training
    }

    # Competition in the current search (same as training: offers with at most 1 stop)
    if eligible:
        p1, p2 = eligible[0], (eligible[1] if len(eligible) > 1 else eligible[0])
        carriers = {_carrier(o) for o in offers if _stops(o) <= 1 and _carrier(o)}
        feats.update(n_eligible_offers=float(len(eligible)), n_distinct_carriers=float(len(carriers) or 1),
                     spread_p2_minus_p1=float(p2 - p1), spread_ratio_p2_to_p1=float(p2 / p1) if p1 > 0 else 1.0)
    else:  # training filled missing search stats with these values
        feats.update(n_eligible_offers=1.0, n_distinct_carriers=1.0, spread_p2_minus_p1=0.0, spread_ratio_p2_to_p1=1.0)

    own_conn = False
    if conn is None:
        if not SUMMARY_DB.exists():
            conn = None
        else:
            conn = connect_summary(readonly=True)
            own_conn = True
    hist, others = [], []
    if conn is not None:
        try:
            hist = conn.execute(
                """SELECT observed_at, min_price FROM fare_searches
                   WHERE origin=? AND destination=? AND departure_date=? AND observed_at >= ? AND observed_at < ?
                   ORDER BY observed_at""",
                (origin, destination, departure_date, _iso(t - dt.timedelta(days=HISTORY_DAYS)), _iso(t))).fetchall()
            others = conn.execute(
                """SELECT departure_date, min_price, observed_at FROM fare_searches
                   WHERE origin=? AND destination=? AND departure_date < ? AND observed_at >= ? AND observed_at <= ?""",
                (origin, destination, departure_date, _iso(t - window), _iso(t))).fetchall()
        finally:
            if own_conn:
                conn.close()

    prices = [float(p) for _, p in hist]
    n = len(prices)
    mean = statistics.fmean(prices) if n else NAN
    feats.update(
        hist_n_prior_quotes=float(n),
        hist_min_60d=min(prices) if n else NAN,
        hist_max_60d=max(prices) if n else NAN,
        hist_mean_60d=mean,
        hist_std_60d=statistics.stdev(prices) if n > 1 else NAN,   # pandas rolling std (ddof=1)
        ratio_to_hist_mean=current_price / mean if n and mean > 0 else NAN,
    )

    # Price 24h ago: nearest earlier search to t-24h within 6 hours
    target = t - dt.timedelta(hours=24)
    best = None
    for ts, p in hist:
        gap = abs(_utc(ts) - target)
        if gap <= LOOKBACK_TOLERANCE and (best is None or gap < best[0]):
            best = (gap, float(p))
    feats["delta_24h"] = current_price - best[1] if best else NAN

    # Other departure dates on this route, leaving within 60 days of the decision
    latest = {}
    decision_local = t.date()
    for d, p, ts in others:
        try:
            lead_other = (dt.date.fromisoformat(d) - decision_local).days
        except ValueError:
            continue
        if 0 < lead_other <= 60 and (d not in latest or ts > latest[d][1]):
            latest[d] = (float(p), ts)
    other_prices = [p for p, _ in latest.values()]
    same_dow = [p for d, (p, _) in latest.items() if dt.date.fromisoformat(d).weekday() == dow]
    fwd_med = statistics.median(other_prices) if other_prices else NAN
    dow_med = statistics.median(same_dow) if same_dow else NAN
    feats.update(
        ratio_to_forward_60d_median=current_price / fwd_med if other_prices and fwd_med > 0 else NAN,
        ratio_to_same_dow_median=current_price / dow_med if same_dow and dow_med > 0 else NAN,
        n_other_forward_dates=float(len(other_prices)),
    )
    feats["has_history"] = n > 0
    return feats
