#!/bin/bash
# Flyvo: start (or restart) the 10-minute fare history request check and the 3-hourly upload on this Mac. Safe to run any time.
cd "$(dirname "$0")" || exit 1
LABEL=com.flyvo.history_requests
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
echo "== What it would do right now =="
(cd flight_ml_collector && "$PY" -u refresh_requested_history.py --plan) || { echo "It couldn't run; nothing was started."; exit 1; }
echo
read -r -p "Start the check every 10 minutes and the upload every 3 hours? Type YES: " ANSWER
[ "$ANSWER" = "YES" ] || { echo "Nothing changed."; exit 0; }
mkdir -p "$HOME/Library/LaunchAgents"
for L in com.flyvo.history_requests com.flyvo.google_history_upload; do
  cp "$PWD/flight_ml_collector/$L.plist" "$HOME/Library/LaunchAgents/$L.plist"
  launchctl bootout "gui/$(id -u)/$L" 2>/dev/null
  if launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/$L.plist"; then echo "Started $L."
  else echo "Couldn't start $L. Try: launchctl load -w \"$HOME/Library/LaunchAgents/$L.plist\""; fi
done
echo "Logs: flight_ml_collector/history_requests.log and flight_ml_collector/google_upload.log"
echo "If a log says 'Operation not permitted': System Settings > Privacy & Security > Files and Folders (or Full Disk Access),"
echo "allow $PY, then run this again."
echo "Tip: the Mac must stay awake for this and the daily 14:20 collector."
