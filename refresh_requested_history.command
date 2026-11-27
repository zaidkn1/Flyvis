#!/bin/bash
# Flyvo: fetch the Google fare history the website asked for (a gap or no history in a customer's fare chart),
# then upload it. Runs every 10 minutes once started with start_history_requests.command. Safe to run by hand.
cd "$(dirname "$0")/flight_ml_collector" || exit 1
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
"$PY" -u refresh_requested_history.py "$@"
