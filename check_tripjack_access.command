#!/bin/bash
# Shows what TripJack sees from this Mac: your public IP addresses, which key is in use (last 6 characters only),
# and TripJack's answer to one tiny test search. Nothing is booked.
cd "$(dirname "$0")"
echo
echo "Your internet address (IPv4): $(curl -4 -s --max-time 8 https://api.ipify.org || echo 'none')"
echo "Your internet address (IPv6): $(curl -6 -s --max-time 8 https://api64.ipify.org || echo 'none')"
python3 - <<'PY'
import re, json, urllib.request, datetime
env=open('flight_ml_collector/.env').read()
m=re.search(r'TRIPJACK_API_KEY\s*=\s*"?([^"\n]+)"?', env)
key=m.group(1).strip() if m else ''
base=(re.search(r'TRIPJACK_BASE_URL\s*=\s*"?([^"\n]+)"?', env) or [None,'https://apitest.tripjack.com'])[1].rstrip('/')
print(f"Key in .env ends with: …{key[-6:]}   (length {len(key)})")
print(f"Server: {base}")
date=(datetime.date.today()+datetime.timedelta(days=30)).isoformat()
body=json.dumps({"searchQuery":{"cabinClass":"ECONOMY","paxInfo":{"ADULT":"1","CHILD":"0","INFANT":"0"},
  "routeInfos":[{"fromCityOrAirport":{"code":"COK"},"toCityOrAirport":{"code":"DXB"},"travelDate":date}],"searchPreferences":{}}}).encode()
req=urllib.request.Request(base+"/fms/v1/air-search-all",data=body,headers={"apikey":key,"Content-Type":"application/json"})
try:
    r=urllib.request.urlopen(req,timeout=40); data=json.loads(r.read() or b"{}"); st=data.get("status") or {}
    if st.get("success"): print("TripJack answered: search OK - access works")
    else: print("TripJack REFUSED:", st.get("httpStatus"), "; ".join(str(e.get("message")) for e in data.get("errors") or [] if isinstance(e,dict)))
except urllib.error.HTTPError as e:
    print("TripJack answered:",e.code, e.read()[:400].decode('utf-8','replace'))
except Exception as e:
    print("Could not reach TripJack:",e)
PY
echo; read -n 1 -s -r -p "Press any key to close"
