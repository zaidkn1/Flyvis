#!/bin/bash
# Flyvo: send the Mac's Google fare history to Firestore (for the hosted site and the booking engine's model).
# 1) adds routes customers searched to the nightly list (once a day), 2) fetches fresh Google prices for paid-but-not-yet-booked
# flights, 3) uploads what changed. Safe to re-run.
cd "$(dirname "$0")/flight_ml_collector" || exit 1
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
if ! "$PY" -c "import firebase_admin" 2>/dev/null; then
  echo "One-time setup missing: run this in Terminal, then try again:"
  echo "  $PY -m pip install firebase-admin"
  exit 1
fi
echo "== $(date '+%d %b %Y %H:%M') =="
"$PY" -u sync_searched_routes.py || echo "(Customer routes not updated; the upload still runs.)"   # at most once a day
"$PY" -u refresh_booked_history.py || echo "(Booked-flight refresh skipped; the upload still runs.)"
"$PY" -u upload_google_history.py
echo "Done."
