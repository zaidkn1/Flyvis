#!/bin/bash
# Lists every airline the TripJack server in flight_ml_collector/.env returns, by running one search per route.
# Resumable: close it any time and run again. Results: scratch/tripjack_airlines.csv
cd "$(dirname "$0")"
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
"$PY" flight_ml_collector/list_tripjack_airlines.py "$@"
echo; read -n 1 -s -r -p "Press any key to close"
