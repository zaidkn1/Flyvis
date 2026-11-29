#!/bin/bash
# Flyvo: second daily Google price-history run: the "far_ahead" routes (India-Gulf), departing 75 days from today
# (~226 searches, ~20 min). Run it at a different time from run_backfill.command (e.g. early morning) so each run stays
# under Google's limit. Together they give each departure date prices from ~135 days before departure down to 10.
cd "$(dirname "$0")" || exit 1
mkdir -p scratch
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
"$PY" -u flight_ml_collector/backfill_google_history.py --far --max 400 2>&1 | tee -a scratch/backfill_far_log.txt
echo; echo "Done. Log: scratch/backfill_far_log.txt. You can close this window."
