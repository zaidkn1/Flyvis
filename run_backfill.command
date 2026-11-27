#!/bin/bash
# Flyvis: one night's Google price-history backfill: every route, departing 10 days from today (~30 min). Run every night.
cd "$(dirname "$0")" || exit 1
mkdir -p scratch
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
"$PY" -u flight_ml_collector/backfill_google_history.py --max 700 2>&1 | tee -a scratch/backfill_log.txt
echo; echo "Done. Log: scratch/backfill_log.txt. You can close this window."
