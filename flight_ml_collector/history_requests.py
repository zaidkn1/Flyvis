"""Notes asking the Mac to fetch Google's fare history for one route and departure date (26 Nov 2026).

The website's fare chart (functions_py/main.py routePriceHistory on the hosted site, server.py on this Mac) leaves a note
in Firestore history_requests/{ORIGIN-DEST_YYYY-MM-DD} when that date's history is missing, thin or more than 2 days old.
refresh_requested_history.py (every 10 minutes on this Mac) fetches them from Google from the home connection, saves them
to fare_summary.sqlite and uploads, so the full chart appears within minutes. Browsers can't read or write these notes
(firestore.rules); only Cloud Functions and the uploader key can.
"""
from __future__ import annotations

import datetime as dt
import re
from typing import Optional

COLLECTION = "history_requests"
CODE = re.compile(r"^[A-Z]{3}$")
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MAX_LEAD_DAYS = 330          # Google Flights shows departures up to about 11 months ahead


def doc_id(origin: str, destination: str, departure: str) -> str:
    return f"{origin}-{destination}_{departure}"


def valid(origin, destination, departure, today: Optional[dt.date] = None) -> Optional[str]:
    """None when the request can be searched, otherwise why not."""
    today = today or dt.date.today()
    if not (isinstance(origin, str) and isinstance(destination, str) and CODE.match(origin) and CODE.match(destination)):
        return "bad_airport"
    if origin == destination:
        return "same_airport"
    if not (isinstance(departure, str) and DAY.match(departure)):
        return "bad_date"
    try:
        dep = dt.date.fromisoformat(departure)
    except ValueError:
        return "bad_date"
    if dep <= today:
        return "departed"
    if dep > today + dt.timedelta(days=MAX_LEAD_DAYS):
        return "too_far_ahead"
    return None


_db = None


def _connect():
    """Firestore with the uploader key (outside the website folder), or None when this Mac has no key."""
    global _db
    if _db is None:
        import upload_google_history as up
        if not up.DEFAULT_KEY.is_file():
            return None
        try:
            _db = up.connect(up.check_key(up.DEFAULT_KEY))
        except SystemExit:
            return None
    return _db


def add(origin: str, destination: str, departure: str) -> bool:
    """Ask for a fresh copy (used by server.py). Never raises: the chart works without it."""
    try:
        if valid(origin, destination, departure):
            return False
        db = _connect()
        if db is None:
            return False
        from google.cloud.firestore_v1 import Increment
        db.collection(COLLECTION).document(doc_id(origin, destination, departure)).set(
            {"origin": origin, "destination": destination, "departure": departure, "status": "pending",
             "requestedAt": dt.datetime.now(dt.timezone.utc), "count": Increment(1)}, merge=True)
        return True
    except Exception as exc:   # noqa: BLE001
        print(f"Couldn't leave a fare history request: {exc}")
        return False
