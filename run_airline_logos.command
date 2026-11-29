#!/bin/bash
# Downloads airline logos into assets/brand/airlines/ (one PNG per airline code).
cd "$(dirname "$0")"
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
"$PY" flight_ml_collector/download_airline_logos.py
echo; read -n 1 -s -r -p "Press any key to close"
