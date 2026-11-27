#!/usr/bin/env python3
"""Which airlines does TripJack (the server set in flight_ml_collector/.env, the test server by default) return?

TripJack has no "list of airlines" call, so this runs one ordinary search per route over the project's route list and
collects every airline (marketing carrier of each segment) that appears in the answers. Nothing is booked, nothing is
written to the databases. Results: scratch/tripjack_airlines.json (resumable) and scratch/tripjack_airlines.csv.
    python3 flight_ml_collector/list_tripjack_airlines.py --plan
    python3 flight_ml_collector/list_tripjack_airlines.py --limit 5          # quick try
    python3 flight_ml_collector/list_tripjack_airlines.py                    # all routes, resumes where it stopped
"""
import argparse, csv, datetime as dt, json, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(ROOT))
OUT = ROOT / "scratch"; STATE = OUT / "tripjack_airlines.json"; CSV = OUT / "tripjack_airlines.csv"


def routes():
    from backfill_google_history import BUILTIN_ROUTES
    import route_list
    return list(dict.fromkeys(list(BUILTIN_ROUTES) + list(route_list.far_ahead(BUILTIN_ROUTES))))


def collect(resp, route, airlines):
    n = 0
    for trip in (resp.get("searchResult", {}).get("tripInfos", {}) or {}).get("ONWARD", []) or []:
        n += 1
        for seg in trip.get("sI", []) or []:
            ai = (seg.get("fD") or {}).get("aI") or {}
            code = str(ai.get("code") or "").strip().upper()
            if not code:
                continue
            a = airlines.setdefault(code, {"name": ai.get("name"), "isLcc": ai.get("isLcc"), "segments": 0, "routes": []})
            a["segments"] += 1
            if route not in a["routes"]:
                a["routes"].append(route)
    return n


def write_csv(airlines):
    with open(CSV, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["code", "name", "lcc", "segments_seen", "routes_seen", "example_routes"])
        for c, a in sorted(airlines.items(), key=lambda kv: -kv[1]["segments"]):
            w.writerow([c, a["name"], a["isLcc"], a["segments"], len(a["routes"]), " ".join(a["routes"][:5])])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--plan", action="store_true"); ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--days", type=int, default=21, help="departure this many days from today")
    ap.add_argument("--gap", type=float, default=1.5, help="seconds between searches")
    a = ap.parse_args()
    rs = routes()
    OUT.mkdir(exist_ok=True)
    st = json.loads(STATE.read_text()) if STATE.exists() else {"done": {}, "airlines": {}}
    todo = [r for r in rs if f"{r[0]}-{r[1]}" not in st["done"]]
    print(f"{len(rs)} routes, {len(todo)} not searched yet, {len(st['airlines'])} airlines found so far.")
    if a.plan:
        return
    from tripjack_client import TripjackClient
    import os, re
    env = (HERE / ".env").read_text() if (HERE / ".env").exists() else ""
    m = re.search(r'TRIPJACK_BASE_URL\s*=\s*"?([^"\n]+)"?', env)
    client = TripjackClient(base_url=m.group(1).strip() if m else "https://apitest.tripjack.com")
    print("Server:", client.base_url)
    date = (dt.date.today() + dt.timedelta(days=a.days)).isoformat()
    fails = 0
    for i, (o, d) in enumerate(todo[: a.limit or None], 1):
        key = f"{o}-{d}"
        try:
            n = collect(client.search_flights(o, d, date), key, st["airlines"])
            st["done"][key] = n; fails = 0
        except Exception as e:
            msg = str(e)[:120]
            if "No flights" in msg or "no result" in msg.lower() or "404" in msg:
                st["done"][key] = 0
            else:
                fails += 1
            print(f"[{i}] {key}: {msg}")
            if fails >= 5:
                print("5 errors in a row - stopping (access or limit problem). Run again later; it resumes."); break
        else:
            print(f"[{i}] {key}: {n} flights; {len(st['airlines'])} airlines so far", flush=True)
        STATE.write_text(json.dumps(st)); write_csv(st["airlines"])
        time.sleep(a.gap)
    write_csv(st["airlines"])
    print(f"Done for now: {len(st['airlines'])} airlines -> {CSV}")


if __name__ == "__main__":
    main()
