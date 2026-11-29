"""One shared cool-down for every Google collector on this Mac.

When Google starts refusing (rate limits, blocked or failed connections) or its page stops parsing, carrying on makes a
block worse and can flag the home connection. So when any collector sees `limit` bad answers in a row, it calls a pause
here, and every collector (12-hourly, nightly backfill, booked flights) skips Google until the pause ends:
  first pause 6 hours; another within 48 hours doubles it (12, then 24 hours at most).
The pause lives in .google_pause.json next to this file. Delete that file to end a pause early.
"""
from __future__ import annotations

import datetime as dt
import json
import os
from pathlib import Path
from typing import List, Optional, Tuple

FILE = Path(__file__).resolve().parent / ".google_pause.json"
BLOCKED = {"rate_limited", "http_error", "network_error"}   # Google refusing or unreachable
BROKEN = {"parse_error"}                                    # Google answered but the page couldn't be read
FIRST_HOURS, MAX_HOURS, REPEAT_WINDOW_H = 6, 24, 48


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def _read(path: Path = FILE) -> dict:
    try:
        data = json.loads(path.read_text())
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def status(path: Path = FILE, now: Optional[dt.datetime] = None) -> Optional[dict]:
    """The current pause {until, reason, by, hours} or None."""
    data, now = _read(path), now or _now()
    try:
        until = dt.datetime.fromisoformat(data.get("until"))
    except (TypeError, ValueError):
        return None
    return data if until > now else None


def paused(by: str, path: Path = FILE, now: Optional[dt.datetime] = None) -> bool:
    """True (and prints why) if Google searches are paused."""
    s = status(path, now)
    if s:
        print(f"⏸  Google searches are paused until {s['until'][:16].replace('T', ' ')} UTC ({s.get('reason')}; "
              f"paused by {s.get('by')}). {by} skips this run. Delete {path.name} to resume early.")
        return True
    return False


def pause(by: str, reason: str, path: Path = FILE, now: Optional[dt.datetime] = None) -> dict:
    now = now or _now()
    data = _read(path)
    recent: List[str] = [t for t in data.get("history", []) if (a := _age_h(t, now)) is not None and 0 <= a < REPEAT_WINDOW_H]
    hours = min(MAX_HOURS, FIRST_HOURS * 2 ** len(recent))
    entry = {"until": (now + dt.timedelta(hours=hours)).isoformat(timespec="seconds"), "reason": reason, "by": by,
             "hours": hours, "at": now.isoformat(timespec="seconds"), "history": recent + [now.isoformat(timespec="seconds")]}
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(entry, indent=1))
    os.replace(tmp, path)
    print(f"⏸  Pausing all Google searches for {hours} h: {reason}.")
    return entry


def _age_h(iso: str, now: dt.datetime) -> Optional[float]:
    try:
        return (now - dt.datetime.fromisoformat(iso)).total_seconds() / 3600
    except (TypeError, ValueError):
        return None


class Streak:
    """Counts bad answers in a row; `add` returns True (after pausing everyone) when the limit is reached."""

    def __init__(self, by: str, limit: int = 3, path: Path = FILE):
        self.by, self.limit, self.path = by, limit, path
        self.blocked = self.broken = 0

    def add(self, status_: Optional[str]) -> bool:
        if status_ in BLOCKED:
            self.blocked, self.broken = self.blocked + 1, 0
        elif status_ in BROKEN:
            self.broken, self.blocked = self.broken + 1, 0
        else:
            self.blocked = self.broken = 0
            return False
        if self.blocked >= self.limit:
            pause(self.by, f"{self.blocked} searches in a row refused or failed (Google may be limiting this connection)", self.path)
            return True
        if self.broken >= self.limit:
            pause(self.by, f"{self.broken} searches in a row couldn't be read (Google's page may have changed: "
                           "update with `pip install -U fast-flights`)", self.path)
            return True
        return False


def status_counts_bad(statuses) -> Tuple[int, int]:
    """(total, failed) for a list of statuses, for the health report."""
    statuses = list(statuses)
    return len(statuses), sum(1 for s in statuses if s in BLOCKED or s in BROKEN)
