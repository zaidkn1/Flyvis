#!/usr/bin/env python3
"""
==============================================================================
FIXED-DATE 12-HOUR REPEAT COLLECTOR FOR UNBROKEN ML TRAJECTORIES
==============================================================================
Monitors fixed calendar departure dates per route (every 5 days, up to 60 days ahead),
keeping each date unchanged until it departs to build continuous price trajectories.

Key Design:
- Rolling anchored calendar dates (see tracked_dates) polled every 12 hours.
- Strict 3-way search logging into SQLite:
    * 'offers_returned' (HTTP 200, parsed offers)
    * 'no_offers_returned' (HTTP 200, clean empty result)
    * 'network_error' / 'parse_error' / 'rate_limited' (failed search attempts)
- Chrome-145 TLS/HTTP-2 browser impersonation via primp with 2.5-4.5s jitter pacing.
- Reuses robust, verified parsing from live_google_collector.
- About 56 routes x 12-13 dates = ~700 searches per sweep (~55 minutes).

Usage:
    python collect_fixed_dates.py --once
    python collect_fixed_dates.py --daemon --interval-hours 12
"""

import argparse
import datetime as dt
import json
import random
import sqlite3
import sys
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "live_quotes.sqlite"

try:
    from primp import Client
    from flight_ml_collector.live_google_collector import fetch_and_parse_route
except ImportError:
    # If running from inside flight_ml_collector directory
    try:
        from live_google_collector import fetch_and_parse_route
        from primp import Client
    except ImportError:
        print("Missing dependencies: pip install primp fast-flights selectolax")
        sys.exit(1)

# Departure dates tracked. Every date is a fixed calendar date that stays in the list until it
# departs, so each one builds an unbroken price history. New dates join at the far end as time
# passes (every 5 days from an anchor, looking 60 days ahead), so the collector never runs dry.
# The original pinned dates are kept until they depart so their histories stay unbroken.
LEGACY_PINNED_DATES = [
    "2026-10-18", "2026-10-22", "2026-10-26", "2026-11-01",
    "2026-11-05", "2026-11-10", "2026-11-15", "2026-11-20",
    "2026-11-28", "2026-12-05"
]
DATE_ANCHOR = dt.date(2026, 11, 5)
DATE_STEP_DAYS = 5
HORIZON_DAYS = 60


def tracked_dates(today=None):
    """Departure dates to search today: rolling anchored dates plus legacy pinned dates,
    from tomorrow up to HORIZON_DAYS ahead."""
    today = today or dt.date.today()
    first = today + dt.timedelta(days=1)
    last = today + dt.timedelta(days=HORIZON_DAYS)
    offset = (first - DATE_ANCHOR).days % DATE_STEP_DAYS
    d = first + dt.timedelta(days=(DATE_STEP_DAYS - offset) % DATE_STEP_DAYS)
    dates = set()
    while d <= last:
        dates.add(d.isoformat())
        d += dt.timedelta(days=DATE_STEP_DAYS)
    dates.update(x for x in LEGACY_PINNED_DATES if first.isoformat() <= x <= last.isoformat())
    return sorted(dates)   # ascending order matters: training compares with earlier dates in the sweep


# Routes. Chosen for Flyvis customers (India domestic trunks, India-Gulf with Kerala, and the
# main long-haul links). The 10 non-India "world mega-routes" were dropped on 2026-11-03: none of
# our customers fly them and fare locks on them lost money in the Nov 2026 simulation.
# 1. Domestic India trunks
DOMESTIC_INDIA_TOP10 = [
    ("DEL", "BOM"), ("BOM", "DEL"),
    ("DEL", "BLR"), ("BLR", "DEL"),
    ("BOM", "BLR"), ("BLR", "BOM"),
    ("DEL", "HYD"), ("HYD", "DEL"),
    ("DEL", "CCU"), ("BOM", "GOI")
]

# 2. India -> outside
INDIA_OUTBOUND_TOP10 = [
    ("DEL", "DXB"), ("BOM", "DXB"),
    ("DEL", "LHR"), ("BOM", "LHR"),
    ("DEL", "BKK"), ("BOM", "SIN"),
    ("BLR", "SIN"), ("DEL", "SIN"),
    ("COK", "DXB"), ("DEL", "JFK")
]

# 3. Outside -> India
INDIA_INBOUND_TOP10 = [
    ("DXB", "DEL"), ("DXB", "BOM"),
    ("LHR", "DEL"), ("LHR", "BOM"),
    ("BKK", "DEL"), ("SIN", "BOM"),
    ("SIN", "BLR"), ("SIN", "DEL"),
    ("DXB", "COK"), ("JFK", "DEL")
]

# 4. Customer routes added 2026-11-03 (from Flyvis bookings: Kerala-Gulf, Sharjah, south India)
CUSTOMER_ROUTES_ADDED = [
    ("COK", "AUH"), ("AUH", "COK"),
    ("COK", "DOH"), ("DOH", "COK"),
    ("CCJ", "DXB"), ("DXB", "CCJ"),
    ("BOM", "SHJ"), ("SHJ", "BOM"),
    ("COK", "BOM"), ("BOM", "COK"),
    ("MAA", "BOM"), ("BOM", "MAA"),
    ("DEL", "COK"), ("COK", "DEL")
]

# 5. More Gulf coverage added 2026-11-03: Gulf-to-Gulf links and more India-Gulf pairs
GULF_ROUTES_ADDED = [
    ("DXB", "DOH"), ("DOH", "DXB"),
    ("DXB", "RUH"), ("RUH", "DXB"),
    ("DXB", "JED"), ("JED", "DXB"),
    ("COK", "SHJ"), ("SHJ", "COK"),
    ("BOM", "AUH"), ("AUH", "BOM"),
    ("CCJ", "JED"), ("COK", "MCT")
]

ALL_CORRIDORS = (
    DOMESTIC_INDIA_TOP10 +
    INDIA_OUTBOUND_TOP10 +
    INDIA_INBOUND_TOP10 +
    CUSTOMER_ROUTES_ADDED +
    GULF_ROUTES_ADDED
)
ALL_40_CORRIDORS = ALL_CORRIDORS  # old name, kept for other scripts


def current_routes():
    """Routes from routes.json "every_12_hours" (re-read every sweep, so edits apply without a restart);
    the built-in ALL_CORRIDORS if the file is missing or broken."""
    try:
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        import route_list
        return route_list.every_12_hours(ALL_CORRIDORS)
    except Exception as exc:
        print(f"⚠️ Route list not loaded ({exc}); using the built-in routes.")
        return list(dict.fromkeys(ALL_CORRIDORS))


def _guard():
    """The shared Google cool-down (google_guard.py); None if it can't be loaded, so collection still works."""
    try:
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        import google_guard
        return google_guard
    except Exception as exc:
        print(f"⚠️ Google cool-down not loaded ({exc}).")
        return None


def build_targets(today=None):
    dates = tracked_dates(today)
    return {corridor: dates for corridor in current_routes()}


FIXED_TARGETS = build_targets()


def get_client():
    return Client(
        impersonate="chrome_145",
        impersonate_os="macos",
        referer=True,
        cookie_store=True,
        timeout=25
    )


def execute_sweep(conn, run_id, dry_run=False):
    """Executes a single sweep over all fixed departure dates for all corridors.
    Returns "paused" when Google searches are paused (shared cool-down), else None."""
    guard = _guard()
    if guard and guard.paused("The 12-hourly collector"):
        return "paused"
    streak = guard.Streak("12-hourly collector", limit=5) if guard else None
    client = get_client()
    cur = conn.cursor()
    global FIXED_TARGETS
    FIXED_TARGETS = build_targets()   # dates roll forward every sweep

    total_searches = sum(len(dates) for dates in FIXED_TARGETS.values())
    now_utc = dt.datetime.now(dt.timezone.utc)
    print(f"\n[{now_utc.strftime('%Y-%m-%d %H:%M:%S UTC')}] Starting sweep (run_id: {run_id})")
    print(f"Targeting {len(FIXED_TARGETS)} routes across {total_searches} fixed departure dates.")

    # Record run entry
    if not dry_run:
        cur.execute("""
            INSERT INTO runs (id, started_at, mode, config_json)
            VALUES (?, ?, 'fixed_dates_sweep', ?)
        """, (run_id, now_utc.isoformat(), json.dumps({f"{k[0]}-{k[1]}": v for k, v in FIXED_TARGETS.items()})))
        conn.commit()

    s_count = 0
    success_count = 0
    empty_count = 0
    error_count = 0
    offers_total = 0

    today = dt.date.today()
    stopped = False

    for (origin, dest), dates in FIXED_TARGETS.items():
        if stopped:
            break
        for dep_date_str in dates:
            s_count += 1
            search_id = str(uuid.uuid4())
            query_key = f"{origin}-{dest}|{dep_date_str}"
            started_at = dt.datetime.now(dt.timezone.utc).isoformat()

            dep_date = dt.date.fromisoformat(dep_date_str)
            lead_days = max(0, (dep_date - today).days)

            print(f"[{s_count:02d}/{total_searches:02d}] 🔍 {query_key} (T-{lead_days}d)...", end=" ", flush=True)

            # Jitter pacing: 2.5s - 4.5s
            time.sleep(random.uniform(2.5, 4.5))

            res = fetch_and_parse_route(
                origin=origin,
                dest=dest,
                dep_date_str=dep_date_str,
                lead_days=lead_days,
                currency="INR",
                client=client
            )

            completed_at = dt.datetime.now(dt.timezone.utc).isoformat()
            status = res.get("status", "unknown")
            http_status = res.get("http_status", 0)
            offers = res.get("offers", [])
            latency = res.get("latency_ms", 0)

            if status == "offers_returned" and len(offers) > 0:
                success_count += 1
                offers_total += len(offers)
                cheapest = min(o['price'] for o in offers)
                print(f"✅ {len(offers)} offers ({latency}ms, min ₹{cheapest:,.0f})")
            elif status == "no_offers_returned":
                empty_count += 1
                print(f"⚠️ Clean empty (0 offers, {latency}ms)")
            else:
                error_count += 1
                err_msg = res.get("error_message", status)
                print(f"❌ Error [{status}] ({err_msg[:40]})")
            if streak and streak.add(status):
                stopped = True   # every collector now pauses; this sweep ends after saving this search

            if not dry_run:
                cur.execute("""
                    INSERT INTO searches (id, campaign_id, run_id, query_key, started_at, completed_at, status, http_status, raw_json)
                    VALUES (?, 'fixed-dates-12h', ?, ?, ?, ?, ?, ?, ?)
                """, (
                    search_id,
                    run_id,
                    query_key,
                    started_at,
                    completed_at,
                    status,
                    http_status,
                    json.dumps({'offers_count': len(offers), 'latency_ms': latency, 'error': res.get('error_message')})
                ))

                # Google's price insights (typical range + ~60-day history) for this route and date
                if res.get("price_insights"):
                    try:
                        try:
                            from flight_ml_collector.challengers.live_features import record_insights
                        except ImportError:
                            from challengers.live_features import record_insights
                        record_insights(origin, dest, dep_date_str, res["price_insights"],
                                        search_id=search_id, source="fixed-dates-12h")
                    except Exception as gi_err:
                        print(f"   (price insights not saved: {gi_err})")

                for o in offers:
                    offer_id = str(uuid.uuid4())
                    cur.execute("""
                        INSERT INTO observations (search_id, offer_id, stage, campaign_id, observed_at, total_amount, currency, normalized_json)
                        VALUES (?, ?, 'live', 'fixed-dates-12h', ?, ?, 'INR', ?)
                    """, (search_id, offer_id, completed_at, o['price'], json.dumps(o)))

                conn.commit()
            if stopped:
                break

    if not dry_run:
        cur.execute("""
            UPDATE runs SET finished_at = ? WHERE id = ?
        """, (dt.datetime.now(dt.timezone.utc).isoformat(), run_id))
        conn.commit()

        # Keep the fare summary (used by the website's book-or-wait signal) up to date
        try:
            try:
                from flight_ml_collector.challengers.live_features import refresh_summary
            except ImportError:
                from challengers.live_features import refresh_summary
            print(f"Fare summary: {refresh_summary()} new searches added.")
        except Exception as summary_err:
            print(f"Warning: fare summary refresh failed: {summary_err}")

        # Audit logging: record predictions with frozen models and reconcile past outcomes
        try:
            from audit_logger import score_and_audit_sweep, reconcile_outcomes
            n_preds = score_and_audit_sweep(conn, run_id)
            n_reconciled = reconcile_outcomes(conn)
            print(f"Audited Predictions: {n_preds} logged for run {run_id}. Reconciled Outcomes: {n_reconciled} updated.")
        except Exception as audit_err:
            print(f"Warning: Audit logging encountered error: {audit_err}")

    print(f"\nSweep Finished: {success_count} offers returned, {empty_count} clean empty, {error_count} errors. Total offers: {offers_total}"
          + (" (stopped early: Google searches paused)" if stopped else "") + "\n")
    return "paused" if stopped else None


def sleep_until(target_dt: dt.datetime, label: str = "next sweep"):
    while True:
        now_utc = dt.datetime.now(dt.timezone.utc)
        remaining = (target_dt - now_utc).total_seconds()
        if remaining <= 0:
            break
        # Sleep in max 30s increments so waking from macOS system sleep resumes immediately
        time.sleep(min(30.0, max(0.5, remaining)))


def main():
    parser = argparse.ArgumentParser(description="Fixed-date 12-hour flight collector")
    parser.add_argument("--once", action="store_true", help="Run a single sweep and exit")
    parser.add_argument("--daemon", action="store_true", help="Run in continuous daemon mode")
    parser.add_argument("--interval-hours", type=float, default=12.0, help="Interval between sweeps (default: 12.0h)")
    parser.add_argument("--dry-run", action="store_true", help="Run without writing to database")
    args = parser.parse_args()

    conn = sqlite3.connect(DB_PATH)

    if args.once or not args.daemon:
        run_id = str(uuid.uuid4())
        execute_sweep(conn, run_id, dry_run=args.dry_run)
        conn.close()
    else:
        print(f"Starting Fixed-Date Daemon (Sweep interval: {args.interval_hours} hours)...")
        cur = conn.cursor()
        cur.execute("SELECT finished_at FROM runs WHERE mode = 'fixed_dates_sweep' AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1")
        row = cur.fetchone()
        if row and row[0]:
            last_finished = dt.datetime.fromisoformat(row[0])
            elapsed = (dt.datetime.now(dt.timezone.utc) - last_finished).total_seconds()
            interval_sec = int(args.interval_hours * 3600)
            if elapsed < interval_sec:
                remaining = int(interval_sec - elapsed)
                next_dt = dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=remaining)
                print(f"Previous sweep completed at {last_finished.strftime('%Y-%m-%d %H:%M:%S UTC')} ({int(elapsed/60)}m ago).")
                print(f"Sleeping for {remaining}s ({round(remaining/3600, 2)}h) until next scheduled sweep at {next_dt.strftime('%Y-%m-%d %H:%M:%S UTC')}...")
                sleep_until(next_dt)

        while True:
            run_id = str(uuid.uuid4())
            result = None
            try:
                result = execute_sweep(conn, run_id, dry_run=args.dry_run)
            except Exception as e:
                print(f"Sweep run error: {e}")
            interval_sec = int(args.interval_hours * 3600)
            next_sweep = dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=interval_sec)
            guard = _guard()
            pause = guard.status() if (result == "paused" and guard) else None
            if pause:   # try again shortly after the pause ends, not a full interval later
                resume = dt.datetime.fromisoformat(pause["until"]) + dt.timedelta(minutes=10)
                next_sweep = min(next_sweep, resume) if resume > dt.datetime.now(dt.timezone.utc) else next_sweep
            print(f"Sleeping for {args.interval_hours} hours until next sweep at {next_sweep.strftime('%Y-%m-%d %H:%M:%S UTC')}...")
            sleep_until(next_sweep)


if __name__ == '__main__':
    main()
