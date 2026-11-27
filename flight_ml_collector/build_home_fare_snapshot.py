"""Build the small fare snapshot that the homepage fare-o-meter reads.

Reads recorded quotes from live_quotes.sqlite (read-only) and writes
data/home-fare-snapshot.json next to the website. Rerun it whenever you want
fresher numbers on the homepage:

    python3 flight_ml_collector/build_home_fare_snapshot.py

For each route it follows one upcoming departure date (the one the collector
has tracked on the most days, at least a week ahead) and takes the cheapest
fare seen for that flight date on each collection day. Today's reading is the
most recent collection day. Nothing here is a prediction: the
verdict is a plain rule based on where today's fare sits in the recorded range
and which way the last few days have moved.
"""
import datetime as dt
import json
import os
import sqlite3
import statistics

HERE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(HERE, "live_quotes.sqlite")
OUT = os.path.join(os.path.dirname(HERE), "data", "home-fare-snapshot.json")
ROUTES = [("DEL", "DXB", "New Delhi", "Dubai"), ("BOM", "LHR", "Mumbai", "London"), ("BOM", "GOI", "Mumbai", "Goa")]
MIN_AHEAD_DAYS = 7


def pick_departure(db, orig, dest):
    latest = db.execute("SELECT MAX(substr(started_at,1,10)) FROM searches WHERE query_key LIKE ?", (f"{orig}-{dest}|%",)).fetchone()[0]
    if not latest:
        return None
    earliest_ok = (dt.date.fromisoformat(latest) + dt.timedelta(days=MIN_AHEAD_DAYS)).isoformat()
    row = db.execute(
        """SELECT substr(query_key,9,10) AS dep, COUNT(DISTINCT substr(started_at,1,10)) AS n
           FROM searches WHERE query_key LIKE ? AND substr(query_key,9,10) >= ?
           GROUP BY dep ORDER BY n DESC, dep ASC LIMIT 1""",
        (f"{orig}-{dest}|%", earliest_ok),
    ).fetchone()
    return row[0] if row else None


def daily_lows(db, orig, dest, dep):
    rows = db.execute(
        """SELECT substr(s.started_at,1,10) AS day, MIN(o.total_amount) AS low, COUNT(*) AS n
           FROM searches s JOIN observations o ON o.search_id = s.id
           WHERE s.query_key = ? AND o.stage IN ('search','live') AND o.currency = 'INR' AND o.total_amount > 0
           GROUP BY day ORDER BY day""",
        (f"{orig}-{dest}|{dep}",),
    ).fetchall()
    return [(d, v) for d, v, _ in rows if v], sum(n for *_, n in rows)


def reading(days):
    values = [v for _, v in days]
    today_day, today = days[-1]
    low, high = min(values), max(values)
    cheaper_than = sum(1 for v in values if v > today) / len(values)
    pos = 1 - cheaper_than
    recent = statistics.mean(values[-3:])
    before = statistics.mean(values[-10:-3]) if len(values) >= 10 else statistics.mean(values[:-3] or values)
    change = (recent - before) / before
    trend = "climbing" if change > 0.03 else "easing" if change < -0.03 else "steady"
    if pos < 0.33:
        zone, tag, verdict = "good", "a proper bargain", "Grab it!"
    elif pos > 0.67:
        zone = "pricey"
        tag, verdict = {"easing": ("pricey, but easing", "Maybe wait."), "climbing": ("pricey, and still climbing", "Don't wait longer."), "steady": ("on the pricey side", "Only if you must.")}[trend]
    else:
        zone = "fair"
        tag, verdict = {"climbing": ("fair, but climbing", "Book now!"), "easing": ("fair, and easing", "Worth watching."), "steady": ("a fair price", "Book when ready.")}[trend]
    return {
        "asOf": today_day, "today": round(today), "low": round(low), "high": round(high),
        "position": round(max(0.0, min(1.0, pos)), 3), "cheaperThanShare": round(cheaper_than, 2),
        "trend": trend, "zone": zone, "tag": tag, "verdict": verdict, "days": len(values), "since": days[0][0],
    }


def main():
    db = sqlite3.connect(f"file:{DB}?mode=ro", uri=True, timeout=10)
    routes = []
    for orig, dest, a, b in ROUTES:
        dep = pick_departure(db, orig, dest)
        if not dep:
            continue
        days, count = daily_lows(db, orig, dest, dep)
        if len(days) < 7:
            continue
        routes.append({"from": orig, "to": dest, "fromCity": a, "toCity": b, "departure": dep, "quotes": count, **reading(days)})
    out = {"generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), 
           "totalObservations": db.execute("SELECT COUNT(*) FROM observations").fetchone()[0],
           "routesWatched": db.execute("SELECT COUNT(DISTINCT substr(query_key,1,7)) FROM searches WHERE status = 'offers_returned'").fetchone()[0],
           "trackingSince": db.execute("SELECT MIN(substr(started_at,1,10)) FROM searches").fetchone()[0],
           "routes": routes}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
