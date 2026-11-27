#!/usr/bin/env python3
"""Add the routes customers search on the site to the nightly Google backfill (routes.json "from_customer_searches").

Every TripJack search the site or the booking engine makes leaves a Firestore fare_history/{COK-DXB_2026-12-10} document
(one per route + departure date, updatedAt = last search). This reads those updated in the last 30 days, ranks routes by
how many route + date + day searches they had, and keeps the busiest (max_from_customer_searches in routes.json, default
100; routes already on the nightly list don't count towards it). Runs at most once a day, so Firestore reads stay small.

  python3 sync_searched_routes.py --plan    # show what it would add, change nothing
  python3 sync_searched_routes.py           # update routes.json
"""
from __future__ import annotations

import argparse
import datetime as dt
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import route_list  # noqa: E402
import upload_google_history as up  # noqa: E402  (same key checks and project)

DAYS = 30
EVERY_HOURS = 20


def searched_routes(db, since: dt.datetime) -> Counter:
    """route -> number of (departure date, search day) pairs seen since `since`."""
    counts: Counter = Counter()
    for snap in db.collection("fare_history").where("updatedAt", ">=", since).select(["lows"]).stream():
        route = snap.id.rsplit("_", 1)[0]
        m = route_list.ROUTE.match(route)
        if not m or m.group(1) == m.group(2):
            continue
        lows = (snap.to_dict() or {}).get("lows") or {}
        days = sum(1 for day in lows if isinstance(day, str) and day >= since.date().isoformat()) or 1
        counts[(m.group(1), m.group(2))] += days
    return counts


def choose(counts: Counter, already: set, limit: int):
    ranked = sorted(((r, n) for r, n in counts.items() if r not in already), key=lambda x: (-x[1], x[0]))
    return ranked[:limit]


def due(path: Path = route_list.FILE) -> bool:
    block = ((route_list._read(path) or {}).get("from_customer_searches") or {})
    try:
        last = dt.datetime.fromisoformat(block.get("updated"))
    except (TypeError, ValueError):
        return True
    return dt.datetime.now(dt.timezone.utc) - last >= dt.timedelta(hours=EVERY_HOURS)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--plan", action="store_true", help="show what would be added; change nothing")
    ap.add_argument("--now", action="store_true", help="run even if it already ran in the last 20 hours")
    ap.add_argument("--key", default=str(up.DEFAULT_KEY))
    a = ap.parse_args(argv)
    if route_list._read() is None:
        sys.exit("routes.json is missing or broken; fix it first (the collectors meanwhile use their built-in lists).")
    if not (a.plan or a.now or due()):
        print("Customer routes were updated in the last 20 hours; nothing to do.")
        return 0

    import firebase_admin
    from firebase_admin import credentials, firestore
    app = firebase_admin.initialize_app(credentials.Certificate(str(up.check_key(Path(a.key)))), {"projectId": up.PROJECT},
                                        name="searched-routes")
    now = dt.datetime.now(dt.timezone.utc)
    counts = searched_routes(firestore.client(app), now - dt.timedelta(days=DAYS))
    nightly = set(route_list.nightly([]))
    limit = route_list.max_from_customer_searches()
    picked = choose(counts, nightly, limit)
    print(f"Searched in the last {DAYS} days: {len(counts)} routes; {sum(1 for r in counts if r in nightly)} already on the nightly list;"
          f" adding {len(picked)} (limit {limit}).")
    for (o, d), n in picked[:30]:
        print(f"  {o}-{d}: {n}")
    if a.plan:
        print("Plan only: routes.json not changed.")
        return 0
    route_list.save_customer_searches([r for r, _ in picked], {f"{o}-{d}": n for (o, d), n in picked},
                                      now.isoformat(timespec="seconds"))
    print("routes.json updated; the next nightly backfill searches them.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
