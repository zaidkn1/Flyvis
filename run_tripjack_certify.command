#!/bin/bash
# Flyvo: TripJack UAT certification. Makes the test bookings TripJack asks for (TEST server only, nothing real) and saves
# the log files in TripJack's folder layout, then zips them: tripjack_cert_logs/Tripjack API Logs Submission Final.zip
#   double-click          -> runs every booking not done yet and re-checks any that were PENDING
#   ./run_tripjack_certify.command --list          what is planned and what is done
#   ./run_tripjack_certify.command --only 3,4      run only those numbers
#   ./run_tripjack_certify.command --cancel-all    cancel all the test bookings (after TripJack signs off)
cd "$(dirname "$0")" || exit 1
mkdir -p scratch
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
ARGS=("$@")
if [ $# -eq 0 ]; then
  read -r -p "Book any booking again with new passenger names (e.g. one stuck PENDING)? Type its number, or just press Enter to skip: " RB
  [ -n "$RB" ] && ARGS+=(--rebook "$RB")
fi
"$PY" -u flight_ml_collector/tripjack_certify.py "${ARGS[@]}" 2>&1 | tee -a scratch/tripjack_certify_log.txt
echo; read -n 1 -s -r -p "Press any key to close"
