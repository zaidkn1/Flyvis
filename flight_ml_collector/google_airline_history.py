#!/usr/bin/env python3
"""Airline-level Google price history, shared by the nightly airline backfill and the booked-flight lookup.
(From 24 Nov 2026 the nightly job covers every route and also makes the unfiltered whole-route search, which it stores in
google_insights too, so it replaces the separate route-level nightly run.)

Why: Google's ~60-day price graph is for the whole route ("cheapest fare that day"). A customer's flight follows the
route's cheapest fare only about a quarter of the time (per-flight data, 14 Nov 2026), but follows the cheapest fare of
its own airline much better (correlation 0.55 against 0.15). Google narrows its graph when the search is filtered by
airline (tested 14 Nov 2026: probe_filter_history.py), so one filtered search per airline gives that airline's series.

Tables (in fare_summary.sqlite, created here; the existing tables are not touched):
  airline_history  one row per search: route + departure date + airline ('ALL' = the unfiltered search) + the same
                   Google insights as google_insights (history_json = [["YYYY-MM-DD", price], ...])
  route_airlines   which airlines to search on a route: the ones that carry about 80% of its flights (at most 5)
  airline_attempts one row per route + airline + departure date tried, so a night never repeats a search

Nothing here talks to Google except `search()`, which is the same call the other collectors use (fetch_and_parse_route),
with the airline filter added. All callers must respect google_guard (shared cool-down).
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sqlite3
import uuid
import zlib
from collections import Counter
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

COVER = 0.80            # airlines that together carry this share of a route's flights
MAX_AIRLINES = 5        # never search more than this many airlines per route
LIST_MAX_AGE_DAYS = 30  # re-read a route's airline list from a fresh unfiltered search after this
FRESH_HOURS = 20        # same as refresh_booked_history.FRESH_HOURS
GROUPS = 4              # four-night rotation (24 Nov 2026: all routes, not only India-Gulf; ~650 searches a night)
ALL = "ALL"             # airline value of the unfiltered (whole route) search
IATA = re.compile(r"^[A-Z0-9]{2}$")   # a real airline code; Google also uses labels such as 'multi' (mixed airlines)

SCHEMA = """
CREATE TABLE IF NOT EXISTS airline_history (
    search_id      TEXT PRIMARY KEY,
    origin         TEXT NOT NULL,
    destination    TEXT NOT NULL,
    departure_date TEXT NOT NULL,
    airline        TEXT NOT NULL,        -- IATA code, or 'ALL' for the unfiltered search
    observed_at    TEXT NOT NULL,
    level_code     INTEGER,
    current_price  REAL,
    typical_price  REAL,
    typical_low    REAL,
    typical_high   REAL,
    history_json   TEXT,
    source         TEXT
);
CREATE INDEX IF NOT EXISTS idx_ah_key ON airline_history(origin, destination, departure_date, airline, observed_at);
CREATE TABLE IF NOT EXISTS route_airlines (
    route      TEXT NOT NULL,            -- 'COK-DXB'
    airline    TEXT NOT NULL,
    name       TEXT,
    flights    INTEGER NOT NULL,         -- distinct flights seen
    share      REAL NOT NULL,
    updated_at TEXT NOT NULL,
    source     TEXT,
    PRIMARY KEY (route, airline)
);
CREATE TABLE IF NOT EXISTS airline_attempts (
    key            TEXT NOT NULL,        -- 'COK-DXB:EK' or 'COK-DXB:ALL'
    departure_date TEXT NOT NULL,
    status         TEXT,
    at             TEXT,
    PRIMARY KEY (key, departure_date)
);
"""


def now_utc() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def ensure(conn: sqlite3.Connection) -> sqlite3.Connection:
    conn.executescript(SCHEMA)
    conn.commit()
    return conn


# ---- which airlines -------------------------------------------------------------------------------------------------

def count_airlines(offers: Iterable[dict]) -> Tuple[Counter, Dict[str, str]]:
    """Distinct flights per airline code from a page's offers, and a code -> name map."""
    seen, names, counts = set(), {}, Counter()
    for o in offers or []:
        code = str(o.get("carrier_code") or "").strip().upper()
        if not IATA.match(code):
            continue
        fid = o.get("canonical_flight_id") or f"{o.get('flight_number')}:{o.get('departure_time')}"
        if (code, fid) in seen:
            continue
        seen.add((code, fid))
        counts[code] += 1
        names.setdefault(code, str(o.get("carrier_name") or code))
    return counts, names


def pick_airlines(counts: Dict[str, int], cover: float = COVER, limit: int = MAX_AIRLINES) -> List[str]:
    """The biggest airlines, until they carry `cover` of the flights; never more than `limit`."""
    total = sum(counts.values())
    if total <= 0:
        return []
    out, running = [], 0
    for code, n in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
        out.append(code)
        running += n
        if running / total >= cover or len(out) >= limit:
            break
    return out


def save_route_airlines(conn, route: str, counts: Dict[str, int], names: Dict[str, str], source: str,
                        now: Optional[dt.datetime] = None) -> List[str]:
    """Replace a route's airline list. Stores every airline seen (with its share); `route_airlines_for` picks."""
    now = now or now_utc()
    total = sum(counts.values())
    if total <= 0:
        return []
    conn.execute("DELETE FROM route_airlines WHERE route=?", (route,))
    for code, n in counts.items():
        conn.execute("INSERT INTO route_airlines VALUES (?,?,?,?,?,?,?)",
                     (route, code, names.get(code, code), int(n), n / total, now.isoformat(), source))
    conn.commit()
    return pick_airlines(counts)


def route_airlines_for(conn, route: str, max_age_days: Optional[int] = LIST_MAX_AGE_DAYS,
                       now: Optional[dt.datetime] = None) -> Optional[List[str]]:
    """Airlines to search on a route, or None when the list is missing or older than max_age_days."""
    rows = conn.execute("SELECT airline, flights, updated_at FROM route_airlines WHERE route=?", (route,)).fetchall()
    if not rows:
        return None
    if max_age_days is not None:
        now = now or now_utc()
        newest = max(dt.datetime.fromisoformat(r[2]) for r in rows)
        if (now - newest).days > max_age_days:
            return None
    return pick_airlines({r[0]: r[1] for r in rows})


def seed_from_flights(conn, rows: Iterable[Tuple[str, str, str]], source: str = "live_quotes",
                      now: Optional[dt.datetime] = None) -> int:
    """rows = (route, airline code, distinct flight id) from the per-flight data already collected."""
    per_route: Dict[str, Counter] = {}
    for route, code, fid in set(rows):
        if IATA.match(str(code or "").upper()):
            per_route.setdefault(route, Counter())[str(code).upper()] += 1
    for route, c in per_route.items():
        save_route_airlines(conn, route, c, {}, source, now)
    return len(per_route)


# ---- storing and finding history ------------------------------------------------------------------------------------

def record(conn, origin: str, destination: str, departure_date: str, airline: str, insights: Optional[dict],
           source: str, observed_at: Optional[dt.datetime] = None) -> bool:
    if not insights:
        return False
    t = (observed_at or now_utc()).astimezone(dt.timezone.utc)
    conn.execute("INSERT OR IGNORE INTO airline_history VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", (
        f"ah-{uuid.uuid4()}", origin.upper(), destination.upper(), departure_date, (airline or ALL).upper(),
        t.isoformat(), insights.get("level_code"), insights.get("current_price"), insights.get("typical_price"),
        insights.get("typical_low"), insights.get("typical_high"), json.dumps(insights.get("history") or []), source))
    conn.commit()
    return True


def attempted(conn, route: str, airline: str, departure_date: str) -> bool:
    return conn.execute("SELECT 1 FROM airline_attempts WHERE key=? AND departure_date=? "
                        "AND status IN ('saved','no_offers_returned')", (f"{route}:{airline}", departure_date)).fetchone() is not None


def mark_attempt(conn, route: str, airline: str, departure_date: str, status: str,
                 now: Optional[dt.datetime] = None) -> None:
    conn.execute("INSERT OR REPLACE INTO airline_attempts VALUES (?,?,?,?)",
                 (f"{route}:{airline}", departure_date, status, (now or now_utc()).isoformat()))
    conn.commit()


def is_fresh(conn, origin: str, destination: str, departure_date: str, airline: str, hours: float = FRESH_HOURS,
             now: Optional[dt.datetime] = None) -> bool:
    """An airline-level reading of this route + date + airline from the last `hours` hours already exists."""
    cutoff = ((now or now_utc()) - dt.timedelta(hours=hours)).isoformat()
    return conn.execute(
        "SELECT 1 FROM airline_history WHERE origin=? AND destination=? AND departure_date=? AND airline=? "
        "AND observed_at>=? AND history_json IS NOT NULL AND history_json<>'[]' LIMIT 1",
        (origin.upper(), destination.upper(), departure_date, airline.upper(), cutoff)).fetchone() is not None


def latest_history(conn, origin: str, destination: str, departure_date: str, airline: str) -> Optional[List[list]]:
    row = conn.execute(
        "SELECT history_json FROM airline_history WHERE origin=? AND destination=? AND departure_date=? AND airline=? "
        "AND history_json<>'[]' ORDER BY observed_at DESC LIMIT 1",
        (origin.upper(), destination.upper(), departure_date, airline.upper())).fetchone()
    return json.loads(row[0]) if row else None


# ---- rotation -------------------------------------------------------------------------------------------

def route_group(route: str, groups: int = GROUPS) -> int:
    """Stable group number of a route (crc32, so it does not change between runs or machines)."""
    return zlib.crc32(route.encode()) % groups


def tonight(routes: Sequence[str], today: Optional[dt.date] = None, groups: int = GROUPS,
            group: Optional[int] = None) -> List[str]:
    """Routes whose group is tonight's group. Over `groups` nights every route is covered once."""
    today = today or dt.date.today()
    g = today.toordinal() % groups if group is None else group
    return [r for r in routes if route_group(r, groups) == g]


# ---- airline of a booking -------------------------------------------------------------------------------------------

_FN = re.compile(r"^\s*([A-Z0-9]{2})\s*\d")


def airline_of(flight_numbers) -> Optional[str]:
    """'EK 512' / 'EK512' / ['6E 1234', '6E 99'] -> 'EK' / '6E'. None when it can't be read."""
    if isinstance(flight_numbers, str):
        flight_numbers = [flight_numbers]
    for fn in flight_numbers or []:
        m = _FN.match(str(fn).upper())
        if m:
            return m.group(1)
    return None


# ---- the one Google call --------------------------------------------------------------------------------------------

def search(client, origin: str, destination: str, departure_date: str, airline: Optional[str] = None) -> dict:
    """One Google Flights search, optionally filtered to one airline. Same reply as fetch_and_parse_route."""
    from live_google_collector import fetch_and_parse_route
    lead = (dt.date.fromisoformat(departure_date) - dt.date.today()).days
    return fetch_and_parse_route(origin, destination, departure_date, lead, currency="INR", client=client,
                                 airlines=[airline] if airline and airline != ALL else None)
