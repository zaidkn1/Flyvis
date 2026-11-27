#!/bin/bash
# Flyvo: the scheduled (14:20) airline-level price-history run. Same as run_airline_backfill.command but never waits for
# a key press. macOS blocks launchd's own bash from ~/Documents, so com.flyvo.airline_backfill.plist opens this file in
# Terminal (which already has access) instead of running it directly.
cd "$(dirname "$0")" || exit 1
mkdir -p scratch
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
echo "=== $(date) scheduled run ===" >> scratch/airline_backfill_log.txt
"$PY" -u flight_ml_collector/backfill_airline_history.py 2>&1 | tee -a scratch/airline_backfill_log.txt
exit 0
