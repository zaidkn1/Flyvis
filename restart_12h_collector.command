#!/bin/bash
# Flyvo: check the 12-hourly Google collector and (re)start it. Safe to run any time.
cd "$(dirname "$0")" || exit 1
LABEL=com.visa.fixed_dates_collector
SRC="$PWD/flight_ml_collector/$LABEL.plist"
DST="$HOME/Library/LaunchAgents/$LABEL.plist"
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3

echo "== Last prices saved, by collector =="
"$PY" - <<'PYEOF'
import sqlite3
c = sqlite3.connect("file:flight_ml_collector/fare_summary.sqlite?mode=ro", uri=True)
for src, last, n in c.execute("SELECT source, MAX(observed_at), COUNT(*) FROM fare_searches GROUP BY source ORDER BY 2 DESC"):
    print(f"  {src:24} last {last[:16].replace('T', ' ')} UTC  ({n} searches)")
PYEOF

echo; echo "== Is the 12-hourly collector scheduled? =="
if launchctl list | grep -q "$LABEL"; then echo "  Yes (loaded)."; else echo "  No: it isn't loaded."; fi
if pgrep -f "collect_fixed_dates.py" >/dev/null; then echo "  Running now (process $(pgrep -f collect_fixed_dates.py | head -1))."; else echo "  Not running."; fi

echo; read -r -p "Restart it now? It starts a sweep straight away (about an hour), then every 12 hours. Type YES: " ANSWER
[ "$ANSWER" = "YES" ] || { echo "Nothing changed."; exit 0; }
mkdir -p "$HOME/Library/LaunchAgents"
cp "$SRC" "$DST"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null
pkill -f "collect_fixed_dates.py" 2>/dev/null
sleep 2
if launchctl bootstrap "gui/$(id -u)" "$DST"; then
  echo "Started. Progress: tail -f flight_ml_collector/fixed_dates_collector.log"
else
  echo "Couldn't start it. Try: launchctl load -w \"$DST\""
fi
echo "Tip: the Mac must stay awake. System Settings → Displays/Energy → prevent automatic sleeping when the display is off."
