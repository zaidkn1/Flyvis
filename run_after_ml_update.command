#!/bin/bash
# Flyvis: apply the 3 Nov 2026 model/collector update and run the Google price-history probe.
# Double-click in Finder (or run in Terminal). Output is also saved to scratch/run_after_ml_update.txt
cd "$(dirname "$0")" || exit 1
mkdir -p scratch
OUT="scratch/run_after_ml_update.txt"
{
  echo "=== $(date) ==="
  echo "--- 1. Restart the fixed-dates collector so it uses the new routes and dates"
  if launchctl print "gui/$(id -u)/com.visa.fixed_dates_collector" >/dev/null 2>&1; then
    launchctl kickstart -k "gui/$(id -u)/com.visa.fixed_dates_collector" && echo "Collector restarted."
  else
    echo "Collector service not found under this user. Loaded services with 'visa' in the name:"
    launchctl list | grep -i visa || echo "(none)"
  fi
  echo "--- 2. Google price-history probe"
  PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
  [ -x "$PY" ] || PY=python3
  "$PY" flight_ml_collector/probe_price_history.py COK DXB 2026-12-10
  "$PY" flight_ml_collector/probe_price_history.py DEL BOM 2026-12-05
  echo "--- Done. Remember to restart server.py yourself (Ctrl+C in its window, then python3 server.py)."
} 2>&1 | tee "$OUT"
echo; echo "Saved to $OUT. You can close this window."
