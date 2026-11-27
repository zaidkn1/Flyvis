#!/bin/bash
# One TripJack search (test server) for a route + date, listing every flight and seats left per fare.
# Usage: double-click (defaults COK -> DXB, 30 days out) or run: ./check_tripjack_seats.command BOM DXB 2026-12-10
cd "$(dirname "$0")"
FROM=${1:-COK}; TO=${2:-DXB}; DATE=${3:-$(date -v+30d +%Y-%m-%d 2>/dev/null || date -d '+30 days' +%Y-%m-%d)}
python3 - "$FROM" "$TO" "$DATE" <<'PY'
import sys
sys.path.insert(0,'.')
from flight_ml_collector.tripjack_client import TripjackClient
import re as _re
def _env_key():
    m=_re.search(r'TRIPJACK_API_KEY\s*=\s*"?([^"\n]+)"?', open('flight_ml_collector/.env').read())
    k=m.group(1).strip(); print(f"Using the key from .env ending …{k[-6:]}"); return k
o,d,dt=sys.argv[1:4]
print(f"\nOne TripJack search: {o} -> {d} on {dt}\n")
data=TripjackClient(api_key=_env_key()).search_flights(o,d,dt)
import json, os, time
os.makedirs('flight_ml_collector/tripjack_samples',exist_ok=True)
raw=f"flight_ml_collector/tripjack_samples/{o}-{d}_{dt}_{time.strftime('%Y%m%d-%H%M%S')}.json"
json.dump(data,open(raw,'w'),indent=1)
print(f"Full TripJack reply saved to {raw}\n")
trips=data.get('searchResult',{}).get('tripInfos',{})
n=0
for leg,items in trips.items():
    for t in items:
        segs=t.get('sI',[])
        flight=' + '.join(f"{s.get('fD',{}).get('aI',{}).get('code','')}{s.get('fD',{}).get('fN','')}" for s in segs)
        dep=(segs[0].get('dt','') if segs else '')[11:16]
        for p in t.get('totalPriceList',[]):
            a=p.get('fd',{}).get('ADULT',{})
            print(f"{flight:<16} dep {dep:<6} {str(p.get('fareIdentifier','')):<14} Rs {a.get('fC',{}).get('TF','?'):<10} seats left: {a.get('sR','not given')}")
            n+=1
print(f"\n{n} fare options from 1 search.")
PY
echo; read -n 1 -s -r -p "Press any key to close"
