#!/usr/bin/env python3
"""Download a logo for every airline code we have seen (Google Flights' own logo files), into assets/brand/airlines/CODE.png.

Codes: every 2-character carrier code in live_quotes.sqlite, plus scratch/tripjack_airlines.csv when it exists.
Existing files are kept. Prints which codes got a logo and which did not. Run from the visa folder:
    python3 flight_ml_collector/download_airline_logos.py
"""
import csv, re, sqlite3, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "brand" / "airlines"
URLS = ["https://www.gstatic.com/flights/airline_logos/70px/{c}.png",
        "https://www.gstatic.com/flights/airline_logos/35px/{c}.png"]


def codes():
    out = set()
    c = sqlite3.connect(f"file:{ROOT/'flight_ml_collector'/'live_quotes.sqlite'}?mode=ro", uri=True)
    for (x,) in c.execute("select distinct json_extract(normalized_json,'$.carrier_code') from observations"):
        out.add(str(x or "").upper())
    p = ROOT / "scratch" / "tripjack_airlines.csv"
    if p.exists():
        out |= {r["code"].upper() for r in csv.DictReader(open(p, encoding="utf-8")) if r.get("code")}
    return sorted(x for x in out if re.fullmatch(r"[A-Z0-9]{2}", x))


def fetch(code):
    for u in URLS:
        try:
            r = urllib.request.urlopen(urllib.request.Request(u.format(c=code), headers={"User-Agent": "Mozilla/5.0"}), timeout=20)
            data = r.read()
            if r.headers.get_content_type() == "image/png" and len(data) > 300:
                return data
        except Exception:
            pass
    return None


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    got, missing, kept = [], [], []
    cs = codes()
    print(f"{len(cs)} airline codes")
    for c in cs:
        f = OUT / f"{c}.png"
        if f.exists():
            kept.append(c); continue
        d = fetch(c)
        if d:
            f.write_bytes(d); got.append(c)
        else:
            missing.append(c)
        time.sleep(0.3)
    print(f"Downloaded {len(got)}, already there {len(kept)}, no logo found {len(missing)}")
    if missing:
        print("No logo for:", " ".join(missing))


if __name__ == "__main__":
    sys.exit(main())
