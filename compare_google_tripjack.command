#!/bin/bash
# Same route + day from Google Flights and the TripJack TEST server; saves both replies for Claude to compare.
# Usage: double-click (defaults COK -> DXB on 8 Dec 2026) or run: ./compare_google_tripjack.command BOM DXB 2026-12-10
cd "$(dirname "$0")"
FROM=${1:-COK}; TO=${2:-DXB}; DATE=${3:-2026-12-08}
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
"$PY" - "$FROM" "$TO" "$DATE" <<'PY'
import sys, os, json, time, re
sys.path.insert(0, '.'); sys.path.insert(0, 'flight_ml_collector')
o, d, day = sys.argv[1:4]
out = 'flight_ml_collector/tripjack_samples'; os.makedirs(out, exist_ok=True)
stamp = f"COMPARE_{o}-{d}_{day}_{time.strftime('%Y%m%d-%H%M%S')}"
print(f"\nComparing {o} -> {d} on {day}\n")
# 1) Google Flights (same scraper as the collector)
try:
    from live_google_collector import fetch_and_parse_route
    g = fetch_and_parse_route(o, d, day, 0, currency="INR")
except Exception as e:
    g = {"status": "error", "error_class": type(e).__name__, "error_message": str(e), "offers": []}
json.dump(g, open(f"{out}/{stamp}_google.json", "w"), indent=1, default=str)
print(f"Google Flights: {g.get('status')}, {len(g.get('offers') or [])} flights")
# 2) TripJack test server
try:
    from flight_ml_collector.tripjack_client import TripjackClient
    k = re.search(r'TRIPJACK_API_KEY\s*=\s*"?([^"\n]+)"?', open('flight_ml_collector/.env').read()).group(1).strip()
    t = TripjackClient(api_key=k).search_flights(o, d, day)
    n = sum(len(v) for v in (t.get('searchResult', {}).get('tripInfos', {}) or {}).values())
    print(f"TripJack (test): {'ok' if (t.get('status') or {}).get('success') else 'refused'}, {n} itineraries")
except Exception as e:
    t = {"error": f"{type(e).__name__}: {e}"}
    print("TripJack (test): error", t["error"])
json.dump(t, open(f"{out}/{stamp}_tripjack.json", "w"), indent=1, default=str)
print(f"\nSaved: {out}/{stamp}_google.json and _tripjack.json\nTell Claude it's done.")
PY
echo; read -n 1 -s -r -p "Press any key to close"
