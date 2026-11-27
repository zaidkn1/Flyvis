#!/usr/bin/env python3
"""Every 3 hours on the Mac (com.flyvo.google_history_upload.plist): the same three steps as upload_google_history.command,
run from Python because macOS blocks launchd's bash from reading ~/Documents.
  1) add routes customers searched to the nightly list (at most once a day),
  2) fetch fresh Google prices for paid-but-not-yet-booked flights,
  3) upload what changed to Firestore (so the daily 14:20 airline collector's prices reach the website).
Each step runs on its own; a failed step doesn't stop the upload."""
import datetime as dt
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
print(f"== {dt.datetime.now():%d %b %Y %H:%M} ==", flush=True)
for script, note in (("sync_searched_routes.py", "Customer routes not updated; the upload still runs."),
                     ("refresh_booked_history.py", "Booked-flight refresh skipped; the upload still runs."),
                     ("upload_google_history.py", None)):
    r = subprocess.run([sys.executable, "-u", str(HERE / script)], cwd=str(HERE), check=False)
    if r.returncode and note:
        print(f"({note})", flush=True)
print("Done.", flush=True)
