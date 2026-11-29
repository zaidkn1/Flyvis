#!/usr/bin/env python3
"""Copy the Mac's Google fare history into Firestore, so the hosted site and the booking engine can use it.

Reads flight_ml_collector/fare_summary.sqlite (read-only) and writes three collections that only this uploader writes
(see functions_py/google_history.py for what reads them):
  google_history/{COK-DXB_2026-12-10}  lows (Google's daily price for that departure), searched ([cheapest, searches] per day)
  google_history_airline/{COK-DXB_2026-12-10_EK}  lows: the same departure's graph for one airline (airline_history table)
  google_routes/{COK-DXB}              days ([cheapest over all departure dates, searches] per day, last 120 days)

Only documents whose content changed since the last upload are written (state in .google_upload_state.json), so a normal
run writes a few hundred documents. Scraping never happens here: this only uploads what the collector already saved.

Key: a Google Cloud service account key with the role "Cloud Datastore User" only (see UPLOADER-SETUP.md), saved OUTSIDE
the website folder, by default ~/.flyvo/uploader-key.json. The script refuses a key inside the website folder (it could
be published with the site) and a key for any project other than fly-s-8baec.

  python3 upload_google_history.py --dry-run     # show what would be uploaded, write nothing
  python3 upload_google_history.py               # upload what changed
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sqlite3
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent
DB = HERE / "fare_summary.sqlite"
STATE = HERE / ".google_upload_state.json"
DEFAULT_KEY = Path.home() / ".flyvo" / "uploader-key.json"
PROJECT = "fly-s-8baec"
IST = timezone(timedelta(hours=5, minutes=30))
PAST_DEPARTURES = 3        # keep departures from 3 days ago (recent trips) ...
FUTURE_DEPARTURES = 365    # ... up to a year ahead
ROUTE_DAYS = 120           # route-level chart: the last 120 days
BATCH = 400                # Firestore allows 500 writes per batch
MAX_PRICE = 10_000_000


def _ok_price(v):
    try:
        p = float(v)
    except (TypeError, ValueError):
        return None
    return round(p, 2) if 0 < p < MAX_PRICE else None


def build(db_path: Path = DB, today: date | None = None):
    """{doc path: data} for every google_history / google_routes document, from the SQLite file only."""
    today = today or datetime.now(IST).date()
    lo, hi = (today - timedelta(days=PAST_DEPARTURES)).isoformat(), (today + timedelta(days=FUTURE_DEPARTURES)).isoformat()
    since = (today - timedelta(days=ROUTE_DAYS)).isoformat()
    docs: dict[str, dict] = {}
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=30)
    try:
        def dep_doc(o, d, dep):
            return docs.setdefault(f"google_history/{o}-{d}_{dep}",
                                   {"origin": o, "destination": d, "departure": dep, "lows": {}, "searched": {}})

        # Google's ~60-day price graph per departure; the latest reading wins for each day (as in the model's training).
        for o, d, dep, hist in con.execute(
                """SELECT origin, destination, departure_date, history_json FROM google_insights
                   WHERE history_json IS NOT NULL AND departure_date BETWEEN ? AND ? ORDER BY observed_at""", (lo, hi)):
            try:
                points = json.loads(hist)
            except ValueError:
                continue
            lows = dep_doc(o, d, dep)["lows"]
            for p in points if isinstance(points, list) else []:
                if isinstance(p, (list, tuple)) and len(p) >= 2 and isinstance(p[0], str) and len(p[0]) == 10:
                    price = _ok_price(p[1])
                    if price is not None:
                        lows[p[0]] = price

        # One airline's graph (airline_history, made by backfill_airline_history.py and refresh_booked_history.py): the
        # wait model's first choice for a customer on that airline. The unfiltered ('ALL') readings are not uploaded.
        try:
            rows = con.execute(
                """SELECT origin, destination, departure_date, airline, history_json FROM airline_history
                   WHERE airline <> 'ALL' AND history_json IS NOT NULL AND departure_date BETWEEN ? AND ?
                   ORDER BY observed_at""", (lo, hi)).fetchall()
        except sqlite3.OperationalError:      # the table appears with the first airline backfill
            rows = []
        for o, d, dep, airline, hist in rows:
            try:
                points = json.loads(hist)
            except ValueError:
                continue
            doc = docs.setdefault(f"google_history_airline/{o}-{d}_{dep}_{airline}",
                                  {"origin": o, "destination": d, "departure": dep, "airline": airline, "lows": {}})
            for p in points if isinstance(points, list) else []:
                if isinstance(p, (list, tuple)) and len(p) >= 2 and isinstance(p[0], str) and len(p[0]) == 10:
                    price = _ok_price(p[1])
                    if price is not None:
                        doc["lows"][p[0]] = price

        # Our own collector searches: cheapest fare (at most 1 stop) per departure and day.
        for o, d, dep, day, cheapest, n in con.execute(
                """SELECT origin, destination, departure_date, substr(observed_at, 1, 10), MIN(min_price), COUNT(*)
                   FROM fare_searches WHERE departure_date BETWEEN ? AND ? AND min_price > 0
                   GROUP BY origin, destination, departure_date, substr(observed_at, 1, 10)""", (lo, hi)):
            price = _ok_price(cheapest)
            if price is not None:
                dep_doc(o, d, dep)["searched"][day] = [price, int(n)]

        # The route across every departure date (chart fallback when one date has too little history).
        for o, d, day, cheapest, n in con.execute(
                """SELECT origin, destination, substr(observed_at, 1, 10), MIN(min_price), COUNT(*)
                   FROM fare_searches WHERE substr(observed_at, 1, 10) >= ? AND min_price > 0
                   GROUP BY origin, destination, substr(observed_at, 1, 10)""", (since,)):
            price = _ok_price(cheapest)
            if price is not None:
                docs.setdefault(f"google_routes/{o}-{d}", {"origin": o, "destination": d, "days": {}})["days"][day] = [price, int(n)]
    finally:
        con.close()
    return {k: v for k, v in docs.items() if v.get("lows") or v.get("searched") or v.get("days")}


def fingerprint(data: dict) -> str:
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":")).encode()).hexdigest()[:20]


def changed(docs: dict, state: dict) -> list[str]:
    return sorted(p for p, data in docs.items() if state.get(p) != fingerprint(data))


def load_state() -> dict:
    try:
        return json.loads(STATE.read_text())
    except (OSError, ValueError):
        return {}


def save_state(state: dict) -> None:
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, sort_keys=True))
    os.replace(tmp, STATE)


def check_key(path: Path) -> Path:
    path = path.expanduser().resolve()
    if not path.is_file():
        sys.exit(f"No uploader key at {path}. See UPLOADER-SETUP.md (step 1).")
    if SITE.resolve() in path.parents:
        sys.exit(f"The key is inside the website folder ({path}), where it could be published with the site. "
                 f"Move it to {DEFAULT_KEY} and try again.")
    try:
        info = json.loads(path.read_text())
    except ValueError:
        sys.exit("The key file isn't valid JSON.")
    if info.get("project_id") != PROJECT:
        sys.exit(f"This key is for project {info.get('project_id')!r}, not {PROJECT}. Nothing was uploaded.")
    return path


def connect(key: Path):
    import firebase_admin
    from firebase_admin import credentials, firestore
    app = firebase_admin.initialize_app(credentials.Certificate(str(key)), {"projectId": PROJECT}, name="google-history-uploader")
    return firestore.client(app)


def upload(docs: dict, paths: list[str], db, state: dict, log=print) -> int:
    from firebase_admin import firestore
    written = 0
    for start in range(0, len(paths), BATCH):
        batch = db.batch()
        part = paths[start:start + BATCH]
        for p in part:
            data = dict(docs[p])
            data["updatedAt"] = firestore.SERVER_TIMESTAMP
            if p.startswith(("google_history/", "google_history_airline/")):   # Firestore TTL removes a departure 30 days after it flew
                data["expireAt"] = datetime.fromisoformat(data["departure"]).replace(tzinfo=timezone.utc) + timedelta(days=30)
            col, doc_id = p.split("/", 1)
            batch.set(db.collection(col).document(doc_id), data)
        batch.commit()
        for p in part:                              # remembered only after Firestore accepted the batch
            state[p] = fingerprint(docs[p])
        save_state(state)
        written += len(part)
        log(f"  uploaded {written} of {len(paths)}")
    return written


# -- health report ------------------------------------------------------------------------------------------------------
# Written to Firestore system_settings/google_history_status on every run (admins can read it; the admin's Fare watch
# and Today pages warn from it). The admin also works out how long ago the Mac last reported, so a Mac that is off, asleep
# or offline shows up there even though it can't send anything. Thresholds below are the same as in js/admin-app.js.
LIVE_DB = HERE / "live_quotes.sqlite"
STATUS_DOC = ("system_settings", "google_history_status")
NOTIFIED = HERE / ".health_notified.json"
# From 24 Nov 2026 one collector does all the Google searching: the daily airline backfill (14:20,
# com.flyvo.airline_backfill.plist -> backfill_airline_history.py). It replaced the 12-hourly collector (stopped 6 Nov) and
# the route-level nightly backfill (stopped 14 Nov). Its whole-route searches (google_insights source 'airline_all') are what
# the website's chart uses, so they are checked on their own: 15-24 Nov the collector ran but saved almost none of them.
STALE_H = {"airline": (30, 54), "wholeRoute": (30, 54)}  # (warn, bad) hours since last saved: runs once a day, bad = 2 missed
RECENT_H = 30                                            # "recent" window: covers yesterday's 14:20 run from any time today
WHOLE_ROUTE_MIN = 50                                     # fewer whole-route searches than this in a run that saved >= 50 = warn
FAIL_SHARE, FAIL_MIN = 0.3, 10                           # bad if >= 30% of at least 10 recent searches were refused/unreadable


def _ro(path: Path):
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=10)


def health(now: datetime | None = None) -> dict:
    """What each Google collector did recently, from the local databases only (read-only)."""
    now = now or datetime.now(timezone.utc)
    since = (now - timedelta(hours=RECENT_H)).isoformat()
    sys.path.insert(0, str(HERE))
    import google_guard
    rep: dict = {"collectors": {}, "pause": None}
    bad = google_guard.BLOCKED | google_guard.BROKEN

    def block(last, statuses):
        statuses = list(statuses)
        return {"lastSavedAt": last, "searches24h": len(statuses), "failed24h": sum(1 for x in statuses if x in bad),
                "saved24h": sum(1 for x in statuses if x == "saved")}

    try:
        with _ro(DB) as c:
            last = c.execute("SELECT MAX(at) FROM airline_attempts WHERE status='saved'").fetchone()[0]
            st = [r[0] for r in c.execute("SELECT status FROM airline_attempts WHERE at >= ?", (since,))]
            rep["collectors"]["airline"] = block(last, st)
            last_w = c.execute("SELECT MAX(observed_at) FROM google_insights WHERE source='airline_all'").fetchone()[0]
            n_w = c.execute("SELECT COUNT(*) FROM google_insights WHERE source='airline_all' AND observed_at >= ?", (since,)).fetchone()[0]
            rep["collectors"]["wholeRoute"] = {"lastSavedAt": last_w, "searches24h": n_w, "failed24h": 0}
            last_b = c.execute("SELECT MAX(observed_at) FROM google_insights WHERE source='booked'").fetchone()[0]
            n_b = c.execute("SELECT COUNT(*) FROM google_insights WHERE source='booked' AND observed_at >= ?", (since,)).fetchone()[0]
            rep["collectors"]["booked"] = {"lastSavedAt": last_b, "searches24h": n_b, "failed24h": 0}
    except sqlite3.Error as exc:
        rep["collectors"]["airline"] = {"error": str(exc)[:120]}
    rep["windowHours"] = RECENT_H
    p = google_guard.status(now=now)
    if p:
        rep["pause"] = {"until": p.get("until"), "reason": p.get("reason"), "by": p.get("by")}
    return rep


def _hours_since(iso, now: datetime):
    try:
        t = datetime.fromisoformat(str(iso))
        t = t if t.tzinfo else t.replace(tzinfo=timezone.utc)
        return (now - t).total_seconds() / 3600
    except (TypeError, ValueError):
        return None


def problems(rep: dict, now: datetime | None = None) -> list[tuple[str, str, str]]:
    """[(key, level warn|bad, text)] for the collectors (the Mac's own check-in age is judged by the admin)."""
    now = now or datetime.now(timezone.utc)
    out = []
    names = {"airline": "The daily airline collector", "wholeRoute": "Whole-route prices (the website's chart)",
             "booked": "Booked-flight refresh"}
    fix = " Check the Mac was awake at 14:20, or double-click run_airline_backfill.command."
    for key, (warn, bad) in STALE_H.items():
        c = rep["collectors"].get(key) or {}
        if key != "airline" and (rep["collectors"].get("airline") or {}).get("error"):
            continue   # the same database; reported once below
        if c.get("error"):
            out.append((key + "-db", "warn", f"{names[key]}: its database couldn't be read ({c['error']})."))
            continue
        h = _hours_since(c.get("lastSavedAt"), now)
        if h is None or h > warn:
            when = "never" if h is None else (f"{h:.0f} hours ago" if h < 48 else f"{h / 24:.0f} days ago")
            out.append((key + "-stale", "bad" if h is None or h > bad else "warn", f"{names[key]} last saved prices {when}.{fix}"))
    a = rep["collectors"].get("airline") or {}
    w = rep["collectors"].get("wholeRoute") or {}
    saved = a.get("saved24h") or 0
    if not a.get("error") and saved >= WHOLE_ROUTE_MIN and (w.get("searches24h") or 0) < WHOLE_ROUTE_MIN:
        out.append(("wholeRoute-few", "warn", f"The airline collector ran but saved only {w.get('searches24h') or 0} whole-route searches "
                                              f"(usually 100-250), so the website's chart isn't getting new prices. Check "
                                              "scratch/airline_backfill_log.txt."))
    for key, c in rep["collectors"].items():
        n, f = c.get("searches24h") or 0, c.get("failed24h") or 0
        if n >= FAIL_MIN and f / n >= FAIL_SHARE:
            out.append((key + "-fail", "bad", f"{names.get(key, key)}: {f} of {n} Google searches failed in the "
                                               f"last {RECENT_H} hours. Google may be blocking this connection, or its page changed."))
    if rep.get("pause"):
        out.append(("pause", "warn", f"Google searches are paused until {str(rep['pause']['until'])[:16].replace('T', ' ')} UTC: "
                                     f"{rep['pause']['reason']}."))
    return out


def notify(found: list, now: datetime | None = None) -> None:
    """A macOS notification for each problem, at most once every 6 hours per problem."""
    if sys.platform != "darwin" or not found:
        return
    import subprocess
    now = now or datetime.now(timezone.utc)
    try:
        seen = json.loads(NOTIFIED.read_text())
    except (OSError, ValueError):
        seen = {}
    for key, level, text in found:
        h = _hours_since(seen.get(key), now)
        if h is not None and h < 6:
            continue
        msg = text.replace("\\", "").replace('"', "'")[:220]
        subprocess.run(["osascript", "-e", f'display notification "{msg}" with title "Flyvo price history" sound name "Basso"'],
                       check=False, capture_output=True)
        seen[key] = now.isoformat()
    NOTIFIED.write_text(json.dumps(seen))


def write_status(db, rep: dict, docs: dict, uploaded: int, found: list) -> None:
    from firebase_admin import firestore
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    newest = max((d for v in docs.values() for d in list(v.get("lows", {})) + list(v.get("searched", {}))), default=None)
    data = {"version": 1, "lastRunAt": now, "uploadedThisRun": uploaded, "newestPriceDay": newest,
            "departures": sum(1 for p in docs if p.startswith("google_history/")), "routes": sum(1 for p in docs if p.startswith("google_routes/")),
            "collectors": rep["collectors"], "pause": rep["pause"], "problems": [{"level": l, "text": t} for _, l, t in found],
            "updatedAt": firestore.SERVER_TIMESTAMP}
    if uploaded:
        data["lastUploadAt"] = now
    db.collection(STATUS_DOC[0]).document(STATUS_DOC[1]).set(data, merge=True)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--dry-run", action="store_true", help="show what would be uploaded; write nothing")
    ap.add_argument("--all", action="store_true", help="upload every document again, changed or not")
    ap.add_argument("--key", default=os.environ.get("FLYVO_UPLOADER_KEY", str(DEFAULT_KEY)))
    a = ap.parse_args(argv)
    if not DB.exists():
        sys.exit(f"No fare history file at {DB}.")
    t = time.time()
    docs = build()
    state = {} if a.all else load_state()
    todo = changed(docs, state)
    deps = sum(1 for p in docs if p.startswith("google_history/"))
    newest = max((day for v in docs.values() for day in list(v.get("lows", {})) + list(v.get("searched", {})) + list(v.get("days", {}))),
                 default="none")
    print(f"{datetime.now(IST):%d %b %Y %H:%M} IST · {deps} departures, {len(docs) - deps} routes · newest price {newest} · "
          f"{len(todo)} to upload ({time.time() - t:.0f}s to read)")
    rep = health()
    found = problems(rep)
    for _, level, text in found:
        print(("❗ " if level == "bad" else "⚠️ ") + text)
    if a.dry_run:
        print("Dry run: nothing written.")
        return 0
    notify(found)
    db = connect(check_key(Path(a.key)))
    n = upload(docs, todo, db, state) if todo else 0
    print(f"Done: {n} documents uploaded." if n else "Nothing changed since the last upload.")
    write_status(db, rep, docs, n, found)   # every run, so the admin can tell the Mac is alive
    return 0


if __name__ == "__main__":
    sys.exit(main())
