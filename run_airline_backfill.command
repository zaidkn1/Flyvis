#!/bin/bash
# Flyvo: airline-level Google price history, one group of the three-night rotation (~150-225 searches, ~20-25 min).
# Double-click, run in Terminal, or let launchd run it daily (com.flyvo.airline_backfill.plist).
# Add --plan to see what it would search without searching. Safe to re-run: finished searches are skipped.
cd "$(dirname "$0")" || exit 1
mkdir -p scratch
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
"$PY" -u flight_ml_collector/backfill_airline_history.py "$@" 2>&1 | tee -a scratch/airline_backfill_log.txt
echo
if [ -t 0 ]; then
  echo "Done. Log: scratch/airline_backfill_log.txt."
  read -n 1 -s -r -p "Press any key to close."
fi
