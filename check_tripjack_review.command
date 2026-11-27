#!/bin/bash
# Test server only: one search, then opens the review and fare rules for ONE fare from the latest saved search, to see the notes
# TripJack shows ("International partner booking..."). Nothing is booked or paid.
# Usage: double-click (COK -> DXB, 30 days out) or ./check_tripjack_review.command BOM DXB 2026-12-10
cd "$(dirname "$0")"
python3 - "$@" <<'PY'
import sys, json, glob, os, time
sys.path.insert(0,'.')
from flight_ml_collector.tripjack_client import TripjackClient
import re as _re
def _env_key():
    m=_re.search(r'TRIPJACK_API_KEY\s*=\s*"?([^"\n]+)"?', open('flight_ml_collector/.env').read())
    k=m.group(1).strip(); print(f"Using the key from .env ending …{k[-6:]}"); return k
o,d=(sys.argv[1:3] if len(sys.argv)>2 else ('COK','DXB'))
dt=sys.argv[3] if len(sys.argv)>3 else time.strftime('%Y-%m-%d', time.localtime(time.time()+30*86400))
c=TripjackClient(api_key=_env_key())
print(f"\nOne TripJack search: {o} -> {d} on {dt}")
data=c.search_flights(o,d,dt)
os.makedirs('flight_ml_collector/tripjack_samples',exist_ok=True)
base=f"flight_ml_collector/tripjack_samples/{o}-{d}_{dt}_{time.strftime('%Y%m%d-%H%M%S')}"
json.dump(data,open(base+'.json','w'),indent=1)
best=None
for t in data['searchResult']['tripInfos'].get('ONWARD',[]):
    for p in t.get('totalPriceList',[]):
        a=p['fd']['ADULT']
        if a.get('cc')!='ECONOMY' or not a.get('bI',{}).get('iB'): continue
        if best is None or a['fC']['TF']<best[1]['fd']['ADULT']['fC']['TF']: best=(t,p)
t,p=best
flight=' + '.join(s['fD']['aI']['code']+s['fD']['fN'] for s in t['sI'])
print(f"\nReviewing {flight} ({p.get('fareIdentifier')}) Rs {p['fd']['ADULT']['fC']['TF']} \n")
stamp=''
for name,call in (('review',lambda: c.review_fare([p['id']]) ),('rules',lambda: c.get_fare_rules(p['id']))):
    try:
        r=call()
    except TypeError:
        r=c.review_fare(p['id']) if name=='review' else None
    except Exception as e:
        r={'error':str(e)}
    out=f"{base}_{name}.json"; json.dump(r,open(out,'w'),indent=1)
    print(f"{name}: saved to {out}")
PY
echo; read -n 1 -s -r -p "Press any key to close"
