#!/usr/bin/env python3
"""
One-off backfill of Google's ~60-day price history for training the new book-or-wait model.

Each Google Flights search for one route and departure date returns that date's daily price
history for about the last 60 days. Searching each route for a few departure dates therefore
gives a large training set quickly. Results go to fare_summary.sqlite (google_insights table,
source 'backfill'); today's fares go to fare_searches as well.

Run on the Mac from the project folder. It resumes where it stopped and is safe to re-run:
    python3 flight_ml_collector/backfill_google_history.py --plan        # count only
    python3 flight_ml_collector/backfill_google_history.py --max 700     # one night's batch (~388 searches, ~30 min)
It stops by itself after 3 rate-limit/network errors in a row.
"""
import argparse
import datetime as dt
import random
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))

GULF = ["DXB", "SHJ", "AUH", "DOH", "MCT", "BAH", "KWI", "RUH", "JED", "DMM"]


def both(pairs):
    out = []
    for a, b in pairs:
        out += [(a, b), (b, a)]
    return out


# India <-> Gulf (the core market). Kerala airports to every Gulf city; metros to the main ones.
INDIA_GULF = both(
    [("COK", g) for g in GULF] +
    [("CCJ", g) for g in GULF] +
    [("TRV", g) for g in ["DXB", "SHJ", "AUH", "DOH", "MCT", "BAH", "KWI", "RUH", "DMM"]] +
    [("CNN", g) for g in ["DXB", "SHJ", "AUH", "DOH", "MCT", "BAH", "KWI", "RUH", "DMM"]] +
    [("IXE", g) for g in ["DXB", "AUH", "DOH", "MCT", "BAH", "KWI", "DMM"]] +
    [("DEL", g) for g in GULF] +
    [("BOM", g) for g in GULF] +
    [("HYD", g) for g in ["DXB", "SHJ", "AUH", "DOH", "MCT", "KWI", "RUH", "JED", "DMM", "BAH"]] +
    [("MAA", g) for g in ["DXB", "SHJ", "AUH", "DOH", "MCT", "KWI", "RUH", "JED", "DMM", "BAH"]] +
    [("BLR", g) for g in ["DXB", "SHJ", "AUH", "DOH", "MCT", "KWI", "RUH", "JED", "DMM", "BAH"]] +
    [("TRZ", g) for g in ["DXB", "SHJ", "AUH", "DOH", "MCT"]] +
    [("LKO", g) for g in ["DXB", "SHJ", "AUH", "DOH", "RUH", "JED"]] +
    [("AMD", g) for g in ["DXB", "SHJ", "AUH", "DOH", "MCT", "KWI", "JED"]]
)

# Between two Gulf cities
GULF_GULF = both([
    ("DXB", "DOH"), ("DXB", "RUH"), ("DXB", "JED"), ("DXB", "DMM"), ("DXB", "KWI"), ("DXB", "BAH"),
    ("DXB", "MCT"), ("SHJ", "RUH"), ("SHJ", "JED"), ("SHJ", "DMM"), ("SHJ", "KWI"), ("SHJ", "BAH"),
    ("SHJ", "MCT"), ("SHJ", "DOH"), ("AUH", "DOH"), ("AUH", "RUH"), ("AUH", "JED"), ("AUH", "KWI"),
    ("AUH", "BAH"), ("AUH", "MCT"), ("DOH", "RUH"), ("DOH", "JED"), ("DOH", "DMM"), ("DOH", "KWI"),
    ("DOH", "BAH"), ("DOH", "MCT"), ("RUH", "JED"), ("RUH", "DMM"), ("JED", "DMM"), ("KWI", "BAH"),
    ("KWI", "RUH"), ("KWI", "JED"), ("BAH", "RUH"), ("MCT", "KWI"),
])

DOMESTIC = both([
    ("DEL", "BOM"), ("DEL", "BLR"), ("DEL", "HYD"), ("DEL", "MAA"), ("DEL", "CCU"), ("BOM", "BLR"),
    ("BOM", "HYD"), ("BOM", "MAA"), ("BOM", "CCU"), ("BLR", "HYD"), ("BLR", "MAA"), ("BLR", "CCU"),
    ("HYD", "MAA"), ("HYD", "CCU"), ("MAA", "CCU"), ("COK", "DEL"), ("COK", "BOM"), ("COK", "BLR"),
    ("COK", "MAA"), ("TRV", "DEL"), ("TRV", "BOM"), ("CCJ", "BOM"), ("DEL", "GOI"), ("BOM", "GOI"),
    ("DEL", "JAI"), ("DEL", "AMD"), ("DEL", "PNQ"), ("BOM", "LKO"),
])

SHORT_INTL = both([
    ("DEL", "SIN"), ("BOM", "SIN"), ("BLR", "SIN"), ("MAA", "SIN"), ("COK", "SIN"), ("DEL", "BKK"),
    ("BOM", "BKK"), ("DEL", "KUL"), ("MAA", "KUL"), ("BOM", "DPS"), ("BOM", "MLE"), ("MAA", "CMB"),
    ("DEL", "KTM"), ("CCU", "DAC"),
])

LONG_HAUL = both([("DEL", "LHR"), ("BOM", "LHR"), ("DEL", "JFK"), ("COK", "LHR"), ("DEL", "YYZ")])

# More international routes to and from India (Zaid, 9 Nov 2026), beyond the Gulf. Pairs already listed above are skipped.
INDIA_INTL = both(
    [("DEL", x) for x in ["SIN", "BKK", "KUL", "HKT", "DPS", "SGN", "HAN", "HKG", "HND", "ICN", "MLE", "CMB", "KTM", "DAC",
                          "LHR", "CDG", "FRA", "AMS", "MUC", "ZRH", "IST", "FCO", "MAN", "JFK", "EWR", "SFO", "ORD", "IAD",
                          "YYZ", "YVR", "SYD", "MEL", "NBO", "JNB", "ADD", "MRU", "TAS", "ALA", "GYD", "TBS"]] +
    [("BOM", x) for x in ["SIN", "BKK", "KUL", "HKT", "DPS", "SGN", "HKG", "MLE", "CMB", "KTM", "LHR", "CDG", "FRA", "AMS",
                          "ZRH", "IST", "MAN", "JFK", "EWR", "SFO", "YYZ", "SYD", "MEL", "NBO", "JNB", "ADD", "MRU", "GYD"]] +
    [("BLR", x) for x in ["SIN", "BKK", "KUL", "HKT", "DPS", "SGN", "HKG", "MLE", "CMB", "LHR", "CDG", "FRA", "AMS", "SFO",
                          "SYD", "MEL"]] +
    [("MAA", x) for x in ["SIN", "BKK", "KUL", "HKT", "CMB", "MLE", "DAC", "LHR", "FRA", "SYD"]] +
    [("HYD", x) for x in ["SIN", "BKK", "KUL", "HKT", "LHR", "FRA", "SYD"]] +
    [("COK", x) for x in ["SIN", "BKK", "KUL", "MLE", "CMB", "LHR"]] +
    [("CCU", x) for x in ["SIN", "BKK", "KUL", "HKT", "DAC", "KTM"]] +
    [("AMD", x) for x in ["SIN", "BKK", "LHR"]] +
    [("TRV", x) for x in ["SIN", "MLE", "CMB"]] +
    [("CCJ", x) for x in ["KUL", "SIN"]]
)

BUILTIN_ROUTES = list(dict.fromkeys(INDIA_GULF + GULF_GULF + DOMESTIC + SHORT_INTL + LONG_HAUL + INDIA_INTL))


def current_routes():
    """(all routes, the ones added from customer searches): routes.json "nightly" plus "from_customer_searches"
    (sync_searched_routes.py). The built-in list if the file is missing or broken."""
    try:
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        import route_list
        base = route_list.nightly(BUILTIN_ROUTES)
        extra = [r for r in route_list.from_customer_searches() if r not in set(base)]
    except Exception as exc:
        print(f"⚠️ Route list not loaded ({exc}); using the built-in routes.")
        return list(BUILTIN_ROUTES), []
    return base + extra, extra


ROUTES = current_routes()[0]
# Only 10 days ahead (Zaid, 7 Nov 2026): a search 10 days before departure returns the price path from ~70 days out
# down to day 10, i.e. complete through the 14-day booking deadline, which is what the wait model (Challenger C,
# challengers/wait_policy_study.py) learns from. Searches further ahead never become complete paths; they were
# ~3/4 of each run. Use --leads 10,25,40,55 to collect the old way (e.g. for Challenger B).
LEAD_DAYS = [10]
# Second run (Zaid, 12 Nov 2026): the India-Gulf routes ("far_ahead" in routes.json) for a departure 75 days ahead.
# That search returns prices from ~75 to ~135 days before departure; 65 days later the same date gets its normal
# 10-days-ahead search (~10-70 days), so together each date has prices from ~135 days down to 10. That is the data
# needed to test waiting on flights more than 60 days away. Saved as source 'backfill_far' so the two runs never
# skip each other's searches. Run it separately from the nightly run (run_backfill_far.command, e.g. early morning)
# to stay under Google's ~700 searches per run.
FAR_LEAD_DAYS = [75]
FAR_SOURCE = "backfill_far"


def plan(today=None, leads=None, routes=None):
    today = today or dt.date.today()
    return [(o, d, (today + dt.timedelta(days=n)).isoformat()) for (o, d) in (routes or ROUTES) for n in (leads or LEAD_DAYS)]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--plan", action="store_true", help="only print how many searches remain")
    ap.add_argument("--max", type=int, default=700, help="searches in this run (default 700, about 1 hour)")
    ap.add_argument("--leads", default=None, help="days ahead to search, e.g. 10,25,40,55 (default: 10)")
    ap.add_argument("--far", action="store_true", help="second run: the far_ahead routes, 75 days ahead (source backfill_far)")
    a = ap.parse_args()
    far = a.far
    leads = [int(x) for x in a.leads.split(",")] if a.leads else (FAR_LEAD_DAYS if far else LEAD_DAYS)
    source = FAR_SOURCE if far else "backfill"

    from flight_ml_collector.challengers import live_features as lf
    conn = lf.connect_summary()
    done = {(r[0], r[1]) for r in conn.execute(
        "SELECT origin || '-' || destination, departure_date FROM google_insights WHERE source=?", (source,))}
    tried = {(r[0], r[1]) for r in conn.execute(
        "SELECT key, departure_date FROM backfill_attempts WHERE status IN ('saved', 'no_offers_returned')")
        if (r[0].startswith("far:") if far else not r[0].startswith("far:"))} if conn.execute(
        "SELECT name FROM sqlite_master WHERE name='backfill_attempts'").fetchone() else set()
    conn.execute("CREATE TABLE IF NOT EXISTS backfill_attempts (key TEXT, departure_date TEXT, status TEXT, at TEXT, PRIMARY KEY (key, departure_date))")
    conn.commit()
    routes, extra = current_routes()
    if far:
        import route_list
        routes, extra = route_list.far_ahead(INDIA_GULF), []
    key = (lambda o, d: f"far:{o}-{d}") if far else (lambda o, d: f"{o}-{d}")
    todo = [(o, d, dep) for o, d, dep in plan(leads=leads, routes=routes) if (f"{o}-{d}", dep) not in done and (key(o, d), dep) not in tried]
    print(f"Second run (far ahead): {len(routes)} routes from \"far_ahead\" in routes.json" if far else
          f"Routes: {len(routes)} ({len(routes) - len(extra)} from the nightly list in routes.json, {len(extra)} added from customer searches)"
          f" x {len(leads)} date(s): {', '.join(str(n) for n in leads)} days ahead")
    if extra:
        print("  Added from customer searches: " + ", ".join(f"{o}-{d}" for o, d in extra[:20]) + (" …" if len(extra) > 20 else ""))
    print(f"Searches tonight: {len(todo)} of {len(routes) * len(leads)} (new departure dates each night)")
    if a.plan or not todo:
        return
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    import google_guard   # shared cool-down with the other collectors
    if google_guard.paused("The nightly backfill"):
        return
    streak = google_guard.Streak("far-ahead backfill" if far else "nightly backfill", limit=3)

    from primp import Client
    from flight_ml_collector.live_google_collector import fetch_and_parse_route
    client = Client(impersonate="chrome_145", impersonate_os="macos", referer=True, cookie_store=True, timeout=25)
    random.shuffle(todo)
    saved = 0
    for i, (o, d, dep) in enumerate(todo[:a.max], 1):
        time.sleep(random.uniform(3.0, 6.0))
        lead = (dt.date.fromisoformat(dep) - dt.date.today()).days
        res = fetch_and_parse_route(o, d, dep, lead, currency="INR", client=client)
        status = res.get("status")
        ins = res.get("price_insights")
        now = dt.datetime.now(dt.timezone.utc)
        if ins:
            lf.record_insights(o, d, dep, ins, observed_at=now, source=source)
            saved += 1
        if res.get("offers"):
            lf.record_search(o, d, dep, res["offers"], observed_at=now, source=source)
        conn.execute("INSERT OR REPLACE INTO backfill_attempts VALUES (?,?,?,?)",
                     (key(o, d), dep, "saved" if ins else status, now.isoformat()))
        conn.commit()
        print(f"[{i}/{min(a.max, len(todo))}] {o}-{d} {dep}: {status}, history {'%d days' % len(ins['history']) if ins else 'none'}", flush=True)
        if streak.add(status):
            print("Stopping: every Google collector is paused for a while (see above). Re-run later; it resumes.")
            break
    print(f"Saved history for {saved} searches this run.")


if __name__ == "__main__":
    main()
