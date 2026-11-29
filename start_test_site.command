#!/bin/bash
# Runs the site on this Mac with flights from TripJack's TEST server (practice data, nothing is booked).
# Double-click, wait for the browser to open, then search a route like Kochi -> Dubai.
cd "$(dirname "$0")"
echo "Stopping any old local server on port 8080..."
lsof -ti tcp:8080 | xargs kill 2>/dev/null; sleep 1
python3 - <<'PY'
import sys, re
sys.path.insert(0, 'functions_py')
try:
    import requests  # noqa
except ImportError:
    sys.exit("Python's 'requests' package is missing. Run: python3 -m pip install --user requests")
m = re.search(r'TRIPJACK_API_KEY\s*=\s*"?([^"\n]+)"?', open('flight_ml_collector/.env').read())
print(f"TripJack test key from .env ends with …{m.group(1).strip()[-6:]}" if m else "No TRIPJACK_API_KEY in flight_ml_collector/.env")
PY
unset TRIPJACK_API_KEY
D=$(date -v+30d +%Y-%m-%d 2>/dev/null || date -d '+30 days' +%Y-%m-%d)
( sleep 3; open "http://localhost:8080/flight-fares.html?from=COK&to=DXB&date=$D" ) &
echo "Starting the site at http://localhost:8080 (keep this window open; close it to stop)."
echo "Fare messages from TripJack appear below."
python3 server.py
