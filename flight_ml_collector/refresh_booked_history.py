#!/usr/bin/env python3
"""Fetch Google's price history for flights customers have paid for but Flyvo hasn't booked yet.

The booking engine's wait model needs a fresh price history (7 days within the last two weeks) for the exact route and
departure date. One Google search returns ~60 days of history for that date, so one search per booked flight per day
is enough. Runs on the Mac from the home connection (never on Google Cloud), before upload_google_history.py.

Reads only origin, destination, travelDate, status and the flight numbers of the locked fare (for the airline code)
of flight_bookings (with the uploader key), searches each route +
date at most once every 20 hours, at most --max searches per run, 3-6 s apart, and stops (pausing every collector, google_guard.py) after 3 refused or unreadable answers in a row.
Results go to fare_summary.sqlite: the whole-route graph to google_insights (source 'booked'), exactly like the nightly
backfill, and, when the booking knows its airline (lockedFare.flightNumbers), that airline's graph to airline_history
(google_airline_history.py). An airline-level reading from the last 20 hours is not searched again.

  python3 refresh_booked_history.py --plan   # list what it would search
  python3 refresh_booked_history.py          # search them
"""
from __future__ import annotations

import argparse
import datetime as dt
import random
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import google_guard  # noqa: E402  (shared cool-down with the other collectors)
import google_airline_history as gah  # noqa: E402  (airline-level history, shared with the nightly airline backfill)
import upload_google_history as up  # noqa: E402  (same key checks and project)

MIN_LEAD, MAX_LEAD = 15, 60       # the wait model's range (functions_py/wait_model.py)
FRESH_HOURS = 20


def booked_flights(key) -> list[tuple[str, str, str, str | None]]:
    """(origin, destination, travel date, airline code or None) of each paid, not yet booked flight."""
    import firebase_admin
    from firebase_admin import credentials, firestore
    app = firebase_admin.initialize_app(credentials.Certificate(str(key)), {"projectId": up.PROJECT}, name="booked-history")
    db = firestore.client(app)
    today = dt.datetime.now(up.IST).date()
    out = set()
    for snap in db.collection("flight_bookings").where("status", "==", "Awaiting booking").select(
            ["origin", "destination", "travelDate", "lockedFare.flightNumbers"]).stream():
        b = snap.to_dict() or {}
        o, d, day = str(b.get("origin") or "").upper(), str(b.get("destination") or "").upper(), str(b.get("travelDate") or "")
        try:
            lead = (dt.date.fromisoformat(day) - today).days
        except ValueError:
            continue
        if len(o) == 3 and len(d) == 3 and o.isalpha() and d.isalpha() and MIN_LEAD <= lead <= MAX_LEAD:
            fn = ((b.get("lockedFare") or {}).get("flightNumbers")) if isinstance(b.get("lockedFare"), dict) else None
            out.add((o, d, day, gah.airline_of(fn)))
    return sorted(out, key=lambda t: (t[0], t[1], t[2], t[3] or ""))


def plan_jobs(conn, flights, fresh_hours: float = FRESH_HOURS, now=None):
    """Searches still needed: the airline-level one first (the model's first choice), then the whole-route one (its
    fallback). A reading from the last `fresh_hours` hours means the search is skipped. Duplicate bookings of the same
    flight need one search."""
    now = now or dt.datetime.now(dt.timezone.utc)
    cutoff = (now - dt.timedelta(hours=fresh_hours)).isoformat()
    airline_jobs, route_jobs = [], []
    for o, d, day, airline in flights:
        if airline and ("airline", o, d, day, airline) not in airline_jobs and not gah.is_fresh(
                conn, o, d, day, airline, fresh_hours, now):
            airline_jobs.append(("airline", o, d, day, airline))
        if ("route", o, d, day, None) not in route_jobs and not conn.execute(
                "SELECT 1 FROM google_insights WHERE origin=? AND destination=? AND departure_date=? AND observed_at>=? LIMIT 1",
                (o, d, day, cutoff)).fetchone():
            route_jobs.append(("route", o, d, day, None))
    return airline_jobs + route_jobs


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--plan", action="store_true", help="only list what would be searched")
    ap.add_argument("--max", type=int, default=40, help="searches in this run (default 40)")
    ap.add_argument("--key", default=str(up.DEFAULT_KEY))
    a = ap.parse_args(argv)
    flights = booked_flights(up.check_key(Path(a.key)))

    from flight_ml_collector.challengers import live_features as lf
    conn = gah.ensure(lf.connect_summary())
    jobs = plan_jobs(conn, flights)
    print(f"Paid, not yet booked, {MIN_LEAD}-{MAX_LEAD} days out: {len(flights)} flight(s); {len(jobs)} search(es) needed "
          f"(an airline-level reading from the last {FRESH_HOURS} h, or a route-level one, is not searched again).")
    for kind, o, d, day, airline in jobs[:a.max]:
        print(f"  {o}-{d} {day} {airline if kind == 'airline' else '(whole route)'}")
    if a.plan or not jobs:
        return 0
    if google_guard.paused("The booked-flight refresh"):
        return 0
    streak = google_guard.Streak("booked-flight refresh", limit=3)

    from primp import Client
    from flight_ml_collector.live_google_collector import fetch_and_parse_route
    client = Client(impersonate="chrome_145", impersonate_os="macos", referer=True, cookie_store=True, timeout=25)
    saved = 0
    for i, (kind, o, d, day, airline) in enumerate(jobs[:a.max], 1):
        time.sleep(random.uniform(3.0, 6.0))
        lead = (dt.date.fromisoformat(day) - dt.date.today()).days
        res = fetch_and_parse_route(o, d, day, lead, currency="INR", client=client,
                                    airlines=[airline] if kind == "airline" else None)
        ins, now = res.get("price_insights"), dt.datetime.now(dt.timezone.utc)
        if kind == "airline":
            if gah.record(conn, o, d, day, airline, ins, "booked", now):
                saved += 1
        else:
            if ins:
                lf.record_insights(o, d, day, ins, observed_at=now, source="booked")
                saved += 1
            if res.get("offers"):
                lf.record_search(o, d, day, res["offers"], observed_at=now, source="booked")
        print(f"[{i}] {o}-{d} {day} {airline if kind == 'airline' else '(whole route)'}: {res.get('status')}, history "
              f"{'%d days' % len(ins['history']) if ins else 'none'}", flush=True)
        if streak.add(res.get("status")):
            print("Stopping: every Google collector is paused for a while (see above).")
            break
    print(f"Fresh history saved for {saved} search(es).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
