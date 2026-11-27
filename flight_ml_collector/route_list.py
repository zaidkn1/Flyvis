"""The one list of routes the Google collectors search (flight_ml_collector/routes.json).

routes.json has three lists. Edit the first two by hand; the third is written automatically.
  "every_12_hours"          collect_fixed_dates.py: departures every 5 days up to 60 days ahead, searched every 12 hours
  "nightly"                 backfill_google_history.py: one departure 10 days ahead per route, every night
  "far_ahead"               backfill_google_history.py --far: one departure 75 days ahead per route, a second run each day
  "from_customer_searches"  added by sync_searched_routes.py: routes customers searched on the site (last 30 days,
                            busiest first, at most "max_from_customer_searches"); searched nightly as well

A route is written "COK-DXB" (one direction; add "DXB-COK" for the way back). If the file is missing or broken, the
collectors keep using their built-in lists and print a warning, so a typo never stops collection.
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Iterable, List, Optional, Tuple

FILE = Path(__file__).resolve().parent / "routes.json"
ROUTE = re.compile(r"^([A-Z]{3})-([A-Z]{3})$")
Route = Tuple[str, str]


def _read(path: Path = FILE) -> Optional[dict]:
    try:
        data = json.loads(path.read_text())
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        print(f"⚠️ routes.json can't be read ({exc}); using the built-in route lists.")
        return None
    return data if isinstance(data, dict) else None


def parse(items: Iterable, where: str = "routes.json") -> List[Route]:
    out: List[Route] = []
    for item in items or []:
        m = ROUTE.match(str(item).strip().upper())
        if not m or m.group(1) == m.group(2):
            print(f"⚠️ {where}: skipped {item!r} (write routes like \"COK-DXB\")")
            continue
        r = (m.group(1), m.group(2))
        if r not in out:
            out.append(r)
    return out


def _section(name: str, default: List[Route], path: Path = FILE) -> List[Route]:
    data = _read(path)
    if data is None or not isinstance(data.get(name), list):
        if data is not None:
            print(f"⚠️ routes.json has no \"{name}\" list; using the built-in one.")
        return list(dict.fromkeys(default))
    routes = parse(data[name], f"routes.json \"{name}\"")
    if not routes:
        print(f"⚠️ routes.json \"{name}\" is empty; using the built-in list.")
        return list(dict.fromkeys(default))
    return routes


def every_12_hours(default: List[Route], path: Path = FILE) -> List[Route]:
    return _section("every_12_hours", default, path)


def nightly(default: List[Route], path: Path = FILE) -> List[Route]:
    return _section("nightly", default, path)


def far_ahead(default: List[Route], path: Path = FILE) -> List[Route]:
    """Routes also searched for a departure FAR_LEAD_DAYS ahead by the second run (run_backfill_far.command)."""
    return _section("far_ahead", default, path)


def from_customer_searches(path: Path = FILE) -> List[Route]:
    data = _read(path) or {}
    block = data.get("from_customer_searches") or {}
    return parse(block.get("routes") if isinstance(block, dict) else [], "routes.json \"from_customer_searches\"")


def max_from_customer_searches(path: Path = FILE, fallback: int = 100) -> int:
    try:
        n = int((_read(path) or {}).get("max_from_customer_searches", fallback))
    except (TypeError, ValueError):
        return fallback
    return max(0, min(n, 300))


def save_customer_searches(routes: List[Route], detail: dict, updated: str, path: Path = FILE) -> None:
    """Replace only the automatic list; the hand-edited lists are left exactly as they are."""
    data = _read(path)
    if data is None:
        raise RuntimeError("routes.json is missing or broken; fix it before customer routes can be added.")
    data["from_customer_searches"] = {"updated": updated, "routes": [f"{o}-{d}" for o, d in routes], "detail": detail}
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
    os.replace(tmp, path)


def write_new_file(every_12h: List[Route], nightly_routes: List[Route], path: Path = FILE) -> None:
    data = {
        "_how_to_edit": [
            "Routes are written \"COK-DXB\" (one direction; add \"DXB-COK\" for the way back).",
            "every_12_hours: departures every 5 days up to 60 days ahead, searched every 12 hours (collect_fixed_dates.py).",
            "nightly: one departure 10 days ahead, searched every night (backfill_google_history.py).",
            "from_customer_searches is filled in automatically from what customers search on the site: don't edit it.",
            "max_from_customer_searches: how many of those to add at most (busiest first).",
            "Changes apply at the next sweep / the next night. If this file is broken, the built-in lists are used.",
        ],
        "every_12_hours": [f"{o}-{d}" for o, d in every_12h],
        "nightly": [f"{o}-{d}" for o, d in nightly_routes],
        "max_from_customer_searches": 100,
        "from_customer_searches": {"updated": None, "routes": [], "detail": {}},
    }
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
