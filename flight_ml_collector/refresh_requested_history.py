#!/usr/bin/env python3
"""Fetch Google's price history for the route + dates the website asked about (Firestore history_requests).

When a customer's fare chart has a gap or no history for their departure date, the site leaves a note
(history_requests.py). This script, every 10 minutes on the Mac (com.flyvo.history_requests.plist), fetches each
requested route + date ONCE from Google Flights from the home connection (never from Google Cloud): one search returns
~60 days of history for that date. It saves it to fare_summary.sqlite (google_insights, source 'requested') and then
runs upload_google_history.py so the hosted site shows the full chart within minutes.

Safety limits, because every Google search carries some risk of being refused:
  * at most --max searches per run (default 6) and HOURLY_CAP per rolling hour (local log .history_requests_log.json),
    3-6 s apart;
  * a route + date already searched in the last FRESH_HOURS (by any collector) or tried in the last FRESH_HOURS
    is not searched again;
  * the shared Google pause (google_guard.py) is respected, and 3 refused or unreadable answers in a row pause every
    collector;
  * bad, past or too-far-ahead requests are closed without searching.

  python3 refresh_requested_history.py --plan   # list what it would search
  python3 refresh_requested_history.py          # search them
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import random
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import google_guard  # noqa: E402
import history_requests as hr  # noqa: E402
import upload_google_history as up  # noqa: E402

FRESH_HOURS = 20
HOURLY_CAP = 20
LOG = HERE / ".history_requests_log.json"


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def _as_utc(v):
    if isinstance(v, dt.datetime):
        return v if v.tzinfo else v.replace(tzinfo=dt.timezone.utc)
    return None


def recent_searches(now: dt.datetime, path: Path = LOG) -> list:
    try:
        stamps = json.loads(path.read_text())
    except (OSError, ValueError):
        stamps = []
    out = []
    for s in stamps if isinstance(stamps, list) else []:
        try:
            t = dt.datetime.fromisoformat(s)
        except (TypeError, ValueError):
            continue
        if 0 <= (now - t).total_seconds() < 3600:
            out.append(s)
    return out


def remember_search(now: dt.datetime, path: Path = LOG) -> None:
    stamps = recent_searches(now, path) + [now.isoformat(timespec="seconds")]
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(stamps))
    os.replace(tmp, path)


def searched_recently(conn, origin: str, destination: str, departure: str, now: dt.datetime) -> bool:
    since = (now - dt.timedelta(hours=FRESH_HOURS)).isoformat()
    row = conn.execute("SELECT MAX(observed_at) FROM google_insights WHERE origin=? AND destination=? AND departure_date=?",
                       (origin, destination, departure)).fetchone()
    return bool(row and row[0] and row[0] >= since)


def plan(requests: list, conn, now: dt.datetime, today: dt.date):
    """Split pending requests into (to_search, to_close) where to_close is [(doc id, result)]."""
    to_search, to_close = [], []
    for r in sorted(requests, key=lambda x: _as_utc(x.get("requestedAt")) or now):
        o, d, dep = r.get("origin"), r.get("destination"), r.get("departure")
        why = hr.valid(o, d, dep, today)
        if why:
            to_close.append((r["id"], why))
        elif searched_recently(conn, o, d, dep, now):
            to_close.append((r["id"], "already_fresh"))
        elif (t := _as_utc(r.get("lastTriedAt"))) and (now - t).total_seconds() < FRESH_HOURS * 3600:
            to_close.append((r["id"], "tried_recently"))
        else:
            to_search.append(r)
    return to_search, to_close


def pending_requests(db) -> list:
    out = []
    for snap in db.collection(hr.COLLECTION).where("status", "==", "pending").limit(100).stream():
        data = snap.to_dict() or {}
        data["id"] = snap.id
        out.append(data)
    return out


def close(db, doc_id: str, result: str, now: dt.datetime, tried: bool = False) -> None:
    data = {"status": "done", "result": result, "doneAt": now}
    if tried:
        data["lastTriedAt"] = now
    db.collection(hr.COLLECTION).document(doc_id).set(data, merge=True)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--plan", action="store_true", help="only list what would be searched")
    ap.add_argument("--max", type=int, default=6, help="searches in this run (default 6)")
    ap.add_argument("--key", default=str(up.DEFAULT_KEY))
    a = ap.parse_args(argv)
    now, today = _now(), dt.date.today()
    db = up.connect(up.check_key(Path(a.key)))
    pending = pending_requests(db)
    if not pending:
        print(f"{now:%d %b %H:%M} UTC · no fare history requests.")
        return 0

    from flight_ml_collector.challengers import live_features as lf
    conn = lf.connect_summary()
    to_search, to_close = plan(pending, conn, now, today)
    room = max(0, min(a.max, HOURLY_CAP - len(recent_searches(now))))
    print(f"{now:%d %b %H:%M} UTC · {len(pending)} request(s): {len(to_search)} to search (room for {room} now), "
          f"{len(to_close)} to close without searching.")
    for r in to_search[:room]:
        print(f"  {r['origin']}-{r['destination']} {r['departure']}")
    if a.plan:
        return 0
    for doc_id, result in to_close:
        close(db, doc_id, result, now)
    saved = 0
    if to_search and room and not google_guard.paused("The fare history requests"):
        streak = google_guard.Streak("fare history requests", limit=3)
        from primp import Client
        from flight_ml_collector.live_google_collector import fetch_and_parse_route
        client = Client(impersonate="chrome_145", impersonate_os="macos", referer=True, cookie_store=True, timeout=25)
        for i, r in enumerate(to_search[:room], 1):
            time.sleep(random.uniform(3.0, 6.0))
            o, d, dep = r["origin"], r["destination"], r["departure"]
            lead = (dt.date.fromisoformat(dep) - today).days
            t = _now()
            remember_search(t)
            res = fetch_and_parse_route(o, d, dep, lead, currency="INR", client=client)
            ins = res.get("price_insights")
            if ins:
                lf.record_insights(o, d, dep, ins, observed_at=t, source="requested")
                saved += 1
            if res.get("offers"):
                lf.record_search(o, d, dep, res["offers"], observed_at=t, source="requested")
            close(db, r["id"], f"{res.get('status')}; history {len(ins['history']) if ins and ins.get('history') else 0} days", t,
                  tried=True)
            print(f"[{i}] {o}-{d} {dep}: {res.get('status')}, history "
                  f"{'%d days' % len(ins['history']) if ins and ins.get('history') else 'none'}", flush=True)
            if streak.add(res.get("status")):
                print("Stopping: every Google collector is paused for a while (see above).")
                break
    if saved:
        print("Uploading the new history so the website shows it…", flush=True)
        subprocess.run([sys.executable, str(HERE / "upload_google_history.py")], cwd=str(HERE), check=False)
    print(f"Fresh history saved for {saved} request(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
