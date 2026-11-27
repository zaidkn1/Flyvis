#!/bin/bash
# Flyvo: re-run the wait-or-book study on the latest price history (a few seconds; read-only on the data).
# Run once a month: as time passes, more departure dates (December, Christmas) have their full price path.
cd "$(dirname "$0")" || exit 1
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
mkdir -p scratch
"$PY" -u flight_ml_collector/challengers/wait_policy_study.py 2>&1 | tee -a scratch/wait_study_log.txt
echo; echo "Done. Log: scratch/wait_study_log.txt. You can close this window."
read -n 1 -s -r -p "Press any key to close"
