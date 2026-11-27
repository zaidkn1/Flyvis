#!/usr/bin/env python3
"""Google price history for every route, whole-route and airline by airline, on a four-night rotation.

Each Google search for one route + departure date + airline returns that airline's ~60-day price graph for the date
(see google_airline_history.py). Each night this searches the routes whose group matches the night (route_group()
splits all routes (routes.json "nightly" + customer-searched + "far_ahead") into four groups), so every route is
covered once every four nights.

Once per route per cycle it also does the old "far ahead" run: one unfiltered search for a departure 75 days out
(prices from ~135 days down to ~75 before departure, stored as source "backfill_far" like run_backfill_far.command did),
now for every route, not only India-Gulf. --no-far skips it.

For every route it makes the normal unfiltered search (the whole route's graph, stored in airline_history as 'ALL' and
also in google_insights, source "airline_all", exactly like the old nightly run, so the wait study and the uploader
read it as before), then one filtered search per airline of the route.

The unfiltered page lists every flight with its airline, so for a route with no airline list yet (or one older than
30 days) the airlines carrying ~80% of the flights (at most 5) are picked from it at no extra cost.

Results go to fare_summary.sqlite (airline_history). The existing google_insights table and the live model are not
touched. Run on the Mac, from the project folder, one night at a time:
    python3 flight_ml_collector/backfill_airline_history.py --plan          # what tonight would search
    python3 flight_ml_collector/backfill_airline_history.py --max 900       # tonight's batch (about 650 searches)
    python3 flight_ml_collector/backfill_airline_history.py --seed          # airline lists from live_quotes.sqlite
It stops by itself after 3 refused or unreadable answers in a row (shared cool-down, google_guard.py), and is safe
to re-run: a route + airline + date already done is skipped.
"""
from __future__ import annotations

import argparse
import datetime as dt
import random
import sqlite3
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT.parent))

import google_airline_history as gah  # noqa: E402

LEAD_DAYS = 10            # same as the nightly backfill: a search 10 days out returns the path from ~70 days down to 10
SOURCE = "airline_backfill"
ALL_SOURCE = "airline_all"   # the unfiltered search, also saved in google_insights / fare_searches
FAR_LEAD_DAYS = 75        # the old run_backfill_far.command: a search 75 days out returns the path from ~135 days down to ~75
FAR_SOURCE = "backfill_far"  # same source name as that old run, so the wait study and the uploader read it as before
EMPTY_MAX = 0.40         # more "no flights" than this in a run = Google was throttling, not airlines not flying
EMPTY_STOP = 0.60        # stop early (after 30 filtered searches) above this


def all_routes() -> list[str]:
    """Every route we collect: routes.json "nightly" (+ routes added from customer searches) and "far_ahead", as 'COK-DXB'."""
    import route_list
    from backfill_google_history import INDIA_GULF, current_routes
    pairs = list(current_routes()[0]) + list(route_list.far_ahead(INDIA_GULF))
    return [f"{o}-{d}" for o, d in dict.fromkeys(pairs)]


def seed_lists(conn, live_db: Path) -> int:
    """Airline lists for the routes already seen in the per-flight data (live_quotes.sqlite)."""
    src = sqlite3.connect(f"file:{live_db}?mode=ro", uri=True, timeout=30)
    rows = src.execute("""
        SELECT DISTINCT json_extract(normalized_json,'$.origin') || '-' || json_extract(normalized_json,'$.destination'),
               json_extract(normalized_json,'$.carrier_code'), json_extract(normalized_json,'$.canonical_flight_id')
        FROM observations WHERE stage='search'""").fetchall()
    src.close()
    return gah.seed_from_flights(conn, [r for r in rows if r[0] and r[1] and r[2]])


def plan(conn, routes, today, group=None, leads=(LEAD_DAYS,), far=FAR_LEAD_DAYS):
    """[(route, airline or None, departure date)]; None = the unfiltered whole-route search (also finds the airlines).
    far: also one unfiltered search per route for a departure that many days ahead (None = skip), no airline searches."""
    out = []
    for route in gah.tonight(routes, today, group=group):
        airlines = gah.route_airlines_for(conn, route, now=dt.datetime.combine(today, dt.time(), dt.timezone.utc))
        for lead in leads:
            dep = (today + dt.timedelta(days=lead)).isoformat()
            if not gah.attempted(conn, route, gah.ALL, dep):
                out.append((route, None, dep))
            out += [(route, a, dep) for a in (airlines or []) if not gah.attempted(conn, route, a, dep)]
        if far:
            fdep = (today + dt.timedelta(days=far)).isoformat()
            if not gah.attempted(conn, route, gah.ALL, fdep):
                out.append((route, None, fdep))
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--plan", action="store_true", help="only print what tonight would search")
    ap.add_argument("--max", type=int, default=900, help="searches in this run (default 900)")
    ap.add_argument("--group", type=int, default=None, help="force a group 0-2 instead of tonight's")
    ap.add_argument("--routes", default=None, help="comma list such as COK-DXB,DXB-COK (instead of all routes)")
    ap.add_argument("--no-far", action="store_true", help="skip the 75-days-ahead whole-route search")
    ap.add_argument("--seed", action="store_true", help="fill airline lists from live_quotes.sqlite and exit")
    a = ap.parse_args(argv)

    from flight_ml_collector.challengers import live_features as lf
    conn = gah.ensure(lf.connect_summary())
    if a.seed:
        print(f"Airline lists saved for {seed_lists(conn, lf.MAIN_DB)} routes from live_quotes.sqlite.")
        return 0

    routes = [r.strip().upper() for r in a.routes.split(",")] if a.routes else all_routes()
    today = dt.date.today()
    far = None if a.no_far else FAR_LEAD_DAYS
    far_dep = (today + dt.timedelta(days=FAR_LEAD_DAYS)).isoformat()
    todo = plan(conn, routes, today, a.group, far=far)
    nights = today.toordinal() % gah.GROUPS if a.group is None else a.group
    print(f"Routes: {len(routes)} (group {nights} of {gah.GROUPS} tonight: {len(gah.tonight(routes, today, group=a.group))}). "
          f"Searches tonight: {len(todo)}; {sum(1 for t in todo if t[1] is None)} of them whole-route (unfiltered), "
          f"{sum(1 for t in todo if t[2] == far_dep and far)} of those for {far_dep} ({FAR_LEAD_DAYS} days ahead).")
    if a.plan or not todo:
        for route, airline, dep in todo[:40]:
            print(f"  {route} {dep} {airline or '(all airlines)'}")
        return 0

    import google_guard
    if google_guard.paused("The airline backfill"):
        return 0
    streak = google_guard.Streak("airline backfill", limit=3)
    from primp import Client
    client = Client(impersonate="chrome_145", impersonate_os="macos", referer=True, cookie_store=True, timeout=25)
    random.shuffle(todo)
    todo.sort(key=lambda t: bool(far) and t[2] == far_dep)   # far-ahead searches last: they never add airline searches
    saved = 0
    queue = list(todo)
    queued = {(r, x, dp) for r, x, dp in todo}
    done = 0
    empty = []          # filtered searches with "no flights": only marked done at the end if the night looked healthy
    filtered = 0
    while queue and done < a.max:
        route, airline, dep = queue.pop(0)
        o, d = route.split("-")
        time.sleep(random.uniform(3.0, 6.0))
        res = gah.search(client, o, d, dep, airline)
        done += 1
        status, ins, now = res.get("status"), res.get("price_insights"), gah.now_utc()
        if airline is None:
            counts, names = gah.count_airlines(res.get("offers"))
            picked = []
            if counts and gah.route_airlines_for(conn, route) is None:   # list missing or older than 30 days: refresh it
                picked = gah.save_route_airlines(conn, route, counts, names, "unfiltered_search", now)
            if gah.record(conn, o, d, dep, gah.ALL, ins, SOURCE, now):
                saved += 1
            is_far = bool(far) and dep == far_dep
            src = FAR_SOURCE if is_far else ALL_SOURCE
            if ins:   # same as the old nightly / far runs, so the wait study, the uploader and the engine read it unchanged
                lf.record_insights(o, d, dep, ins, observed_at=now, source=src)
            if res.get("offers"):
                lf.record_search(o, d, dep, res["offers"], observed_at=now, source=src)
            gah.mark_attempt(conn, route, gah.ALL, dep, "saved" if ins else status, now)
            # a route with no airline list yet: search the airlines just found tonight too (inside the same cap)
            for x in ([] if is_far else picked):
                if (route, x, dep) not in queued and not gah.attempted(conn, route, x, dep):
                    queued.add((route, x, dep)); queue.append((route, x, dep))
            print(f"[{done}] {route} {dep} all airlines{' (far ahead)' if is_far else ''}: {status}" + (f" -> airlines {', '.join(picked)}" if picked else ""), flush=True)
        else:
            if gah.record(conn, o, d, dep, airline, ins, SOURCE, now):
                saved += 1
            filtered += 1
            if not ins and status == "no_offers_returned":
                empty.append((route, airline, dep, now))
            else:
                gah.mark_attempt(conn, route, airline, dep, "saved" if ins else status, now)
            print(f"[{done}] {route} {dep} {airline}: {status}, history "
                  f"{'%d days' % len(ins['history']) if ins else 'none'}", flush=True)
        if streak.add(status):
            print("Stopping: every Google collector is paused for a while (see above). Re-run later; it resumes.")
            break
        if filtered >= 30 and len(empty) / filtered > EMPTY_STOP:
            print(f"Stopping: {len(empty)} of {filtered} airline searches came back with no flights - Google looks throttled. "
                  "Those are not marked done; re-run later.")
            break
    healthy = filtered == 0 or len(empty) / filtered <= EMPTY_MAX
    if healthy:
        for route, airline, dep, t in empty:
            gah.mark_attempt(conn, route, airline, dep, "no_offers_returned", t)
    else:
        print(f"Warning: {len(empty)} of {filtered} airline searches had no flights (normal is about 1 in 7). "
              "They are not marked done and will be tried again.")
    print(f"Saved history for {saved} searches this run ({len(queue)} left for another run).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
