#!/usr/bin/env python3
"""
Probe: does the Google Flights page our scraper downloads contain a price-history series?

Run on the Mac from the project folder (one search, no database writes):
    python3 flight_ml_collector/probe_price_history.py DEL DXB 2026-12-10

It fetches one results page exactly like the collector, saves it to
scratch/probe_<route>_<date>.html, and searches Google's embedded data for lists of
(date, price) pairs that look like a 60-day price history. Send Claude the printed summary.
"""
import datetime as dt
import json
import sys
from pathlib import Path

from primp import Client
from selectolax.lexbor import LexborHTMLParser
from fast_flights import FlightQuery, create_query

ROOT = Path(__file__).resolve().parent.parent


def series_like(node, path=""):
    """Yields (path, list) for lists of >=10 [timestamp-or-date, price] pairs."""
    if isinstance(node, list):
        pairs = [x for x in node if isinstance(x, list) and len(x) >= 2
                 and isinstance(x[0], (int, float)) and isinstance(x[1], (int, float))]
        if len(pairs) >= 10 and len(pairs) >= 0.8 * len(node):
            stamps = [p[0] for p in pairs]
            if all(1.5e12 < s < 2.0e12 for s in stamps) or all(1.5e9 < s < 2.0e9 for s in stamps):
                yield path, pairs
        for i, x in enumerate(node):
            yield from series_like(x, f"{path}[{i}]")


def main():
    args = sys.argv[1:]
    origin = args[0].upper() if len(args) > 0 else "DEL"
    dest = args[1].upper() if len(args) > 1 else "DXB"
    date = args[2] if len(args) > 2 else (dt.date.today() + dt.timedelta(days=37)).isoformat()
    q = create_query(flights=[FlightQuery(date=date, from_airport=origin, to_airport=dest)],
                     seat="economy", trip="one-way", currency="INR")
    res = Client(impersonate="chrome_145", impersonate_os="macos", referer=True, cookie_store=True).get(
        "https://www.google.com/travel/flights", params=q.params(), timeout=25)
    out = ROOT / "scratch" / f"probe_{origin}-{dest}_{date}.html"
    out.parent.mkdir(exist_ok=True)
    out.write_text(res.text, encoding="utf-8")
    print(f"HTTP {res.status_code}, {len(res.text):,} characters, saved to {out}")
    found = 0
    for script in LexborHTMLParser(res.text).css("script"):
        txt = script.text() or ""
        if "data:" not in txt:
            continue
        try:
            payload = json.loads(txt.split("data:", 1)[1].rsplit(", sideChannel", 1)[0])
        except Exception:
            continue
        for path, pairs in series_like(payload):
            found += 1
            first, last = pairs[0], pairs[-1]
            conv = lambda s: dt.datetime.utcfromtimestamp(s / 1000 if s > 1e11 else s).date()
            print(f"Series at {script.attributes.get('class')}{path}: {len(pairs)} points, "
                  f"{conv(first[0])} ₹{first[1]:,} ... {conv(last[0])} ₹{last[1]:,}")
    if not found:
        print("No price-history series found in this page. (Google may only add it for some searches, "
              "or load it separately when the chart is opened.)")
    phrases = [p for p in ("typical", "Prices are currently", "price history") if p in res.text]
    print("Price-insight phrases in page:", phrases or "none")


if __name__ == "__main__":
    main()
