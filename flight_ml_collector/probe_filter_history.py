#!/usr/bin/env python3
"""
Probe 2: does Google's ~60-day price-history graph change when the search is filtered?

If it does, we can get past prices for an airline / nonstop / departure-time slice
(close to one specific flight). Run on the Mac from the visa folder:
    python3 flight_ml_collector/probe_filter_history.py DEL DXB 2026-12-21
Makes 6 Google searches, 8 s apart. Nothing is written to any database.
"""
import json
import sys
import time
import datetime as dt
from pathlib import Path

from primp import Client
from selectolax.lexbor import LexborHTMLParser
from fast_flights import FlightQuery, create_query

ROOT = Path(__file__).resolve().parent.parent


def series_like(node, path=""):
    if isinstance(node, list):
        pairs = [x for x in node if isinstance(x, list) and len(x) >= 2
                 and isinstance(x[0], (int, float)) and isinstance(x[1], (int, float))]
        if len(pairs) >= 10 and len(pairs) >= 0.8 * len(node):
            stamps = [p[0] for p in pairs]
            if all(1.5e12 < s < 2.0e12 for s in stamps) or all(1.5e9 < s < 2.0e9 for s in stamps):
                yield path, pairs
        for i, x in enumerate(node):
            yield from series_like(x, f"{path}[{i}]")


def day(s):
    return dt.datetime.fromtimestamp(s / 1000 if s > 1e11 else s, dt.timezone.utc).date().isoformat()


def fetch(client, origin, dest, date, label, **flt):
    q = create_query(flights=[FlightQuery(date=date, from_airport=origin, to_airport=dest, **flt)],
                     seat="economy", trip="one-way", currency="INR")
    res = client.get("https://www.google.com/travel/flights", params=q.params(), timeout=25)
    out = ROOT / "scratch" / f"probe2_{origin}-{dest}_{date}_{label}.html"
    out.parent.mkdir(exist_ok=True)
    out.write_text(res.text, encoding="utf-8")
    best = None
    for script in LexborHTMLParser(res.text).css("script"):
        txt = script.text() or ""
        if "data:" not in txt:
            continue
        try:
            payload = json.loads(txt.split("data:", 1)[1].rsplit(", sideChannel", 1)[0])
        except Exception:
            continue
        for path, pairs in series_like(payload):
            if best is None or len(pairs) > len(best):
                best = pairs
    return res.status_code, best


def main():
    a = sys.argv[1:]
    origin = a[0].upper() if len(a) > 0 else "DEL"
    dest = a[1].upper() if len(a) > 1 else "DXB"
    date = a[2] if len(a) > 2 else (dt.date.today() + dt.timedelta(days=37)).isoformat()
    variants = [
        ("all", {}),
        ("nonstop", {"max_stops": 0}),
        ("EK", {"airlines": ["EK"]}),
        ("AI", {"airlines": ["AI"]}),
        ("EK_morning", {"airlines": ["EK"], "earliest_departure_hour": 6, "latest_departure_hour": 10}),
        ("EK_night", {"airlines": ["EK"], "earliest_departure_hour": 20, "latest_departure_hour": 23}),
    ]
    client = Client(impersonate="chrome_145", impersonate_os="macos", referer=True, cookie_store=True)
    base = None
    print(f"{origin}-{dest} departing {date}")
    for label, flt in variants:
        try:
            status, s = fetch(client, origin, dest, date, label, **flt)
        except Exception as e:
            print(f"{label:11} ERROR {e}")
            time.sleep(8)
            continue
        if not s:
            print(f"{label:11} HTTP {status}: no price-history series in the page")
        else:
            prices = [p[1] for p in s]
            line = f"{label:11} {len(s)} pts  {day(s[0][0])} ₹{prices[0]:,.0f} ... {day(s[-1][0])} ₹{prices[-1]:,.0f}"
            if base is None:
                base = dict((day(p[0]), p[1]) for p in s)
            else:
                same = sum(1 for p in s if base.get(day(p[0])) == p[1])
                line += f"   identical to 'all' on {same}/{len(s)} days"
            print(line)
        time.sleep(8)
    print("Done. If the filtered series differ from 'all', Google filters its price graph.")


if __name__ == "__main__":
    main()
