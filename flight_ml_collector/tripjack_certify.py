#!/usr/bin/env python3
"""TripJack UAT certification runner (Flights API v2) -- TEST server only.

Makes the test bookings TripJack asks for (one-way, return, multi-city, special return, passport, GST, baggage + meal)
and saves, for every booking, the 8 files TripJack wants in exactly their folder layout:

    <out>/Tripjack API Logs Submission Final/{oneway,roundtrip,multicity}/<ROUTE>-<PAX>-<DIRECT|CONNECTING>/
        SearchRequest.json  SearchResponse.json  ReviewRequest.json  ReviewResponse.json
        BookingRequest.json BookingResponse.json BookingDetailRequest.json BookingDetailResponse.json

then zips that folder. Responses are saved as TripJack sent them (only re-indented). Nothing is edited.

Usage (from the visa folder; the double-click wrapper is run_tripjack_certify.command):
    python3 flight_ml_collector/tripjack_certify.py --list                 # the planned bookings, no calls
    python3 flight_ml_collector/tripjack_certify.py                        # run everything not done yet
    python3 flight_ml_collector/tripjack_certify.py --only 1,2,5           # run some (numbers from --list)
    python3 flight_ml_collector/tripjack_certify.py --refresh              # re-check bookings still PENDING
    python3 flight_ml_collector/tripjack_certify.py --cancel-all           # cancel every test booking made
It can be re-run safely: a booking that already succeeded is skipped (TripJack rejects the same flight + same
passenger names twice anyway, error 816). Settings (contact, GST, passenger names) live in
tripjack_cert_logs/cert_config.json, created on the first run.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import random
import re
import sys
import time
import zipfile
from pathlib import Path

BASE = "https://apitest.tripjack.com"
ROOT = Path(__file__).resolve().parent
OUT_ROOT = ROOT.parent / "tripjack_cert_logs"
ZIP_DIR = "Tripjack API Logs Submission Final"
INDIA = {"DEL", "BOM", "MAA", "BLR", "HYD", "CCU", "COK", "CCJ", "TRV", "GOI", "PNQ", "AMD", "JAI", "LKO", "CNN", "IXE", "TRZ"}
FILES = ["SearchRequest", "SearchResponse", "ReviewRequest", "ReviewResponse",
         "BookingRequest", "BookingResponse", "BookingDetailRequest", "BookingDetailResponse"]

# (kind, [(from, to), ...], (adults, children, infants), shape, extras). shape: DIRECT / CONNECTING.
# extras: "special" prefers a special return fare, "gst" adds GST details, "ssr" books an LCC fare with baggage + meal.
CASES = [
    ("oneway", [("DEL", "BOM")], (1, 0, 0), "DIRECT", ""),
    ("oneway", [("DEL", "BOM")], (1, 0, 0), "CONNECTING", ""),
    ("oneway", [("DEL", "DXB")], (2, 2, 0), "DIRECT", ""),
    ("oneway", [("BOM", "SIN")], (2, 2, 0), "CONNECTING", ""),
    ("oneway", [("MAA", "DMK")], (3, 2, 0), "DIRECT", ""),
    ("oneway", [("DXB", "BKK")], (5, 3, 2), "DIRECT", ""),
    ("oneway", [("DXB", "BKK")], (5, 3, 2), "CONNECTING", ""),
    ("roundtrip", [("DEL", "BOM"), ("BOM", "DEL")], (1, 0, 0), "DIRECT", ""),
    ("roundtrip", [("DEL", "BOM"), ("BOM", "DEL")], (1, 0, 0), "CONNECTING", ""),
    ("roundtrip", [("DEL", "BOM"), ("BOM", "DEL")], (3, 2, 0), "DIRECT", "special"),
    ("roundtrip", [("DEL", "BOM"), ("BOM", "DEL")], (5, 3, 2), "CONNECTING", ""),
    ("roundtrip", [("DEL", "DXB"), ("DXB", "DEL")], (2, 2, 0), "DIRECT", ""),
    ("multicity", [("MAA", "BLR"), ("BLR", "BOM"), ("BOM", "DEL")], (5, 3, 1), "CONNECTING", ""),
    ("multicity", [("DEL", "BKK"), ("HKT", "BKK"), ("BKK", "DEL")], (4, 2, 2), "DIRECT", ""),
    ("multicity", [("BLR", "BKK"), ("BKK", "DXB"), ("DXB", "SIN")], (4, 2, 2), "CONNECTING", ""),
    ("oneway", [("DEL", "BOM")], (1, 0, 0), "DIRECT", "gst"),
    ("oneway", [("DEL", "BOM")], (2, 1, 0), "DIRECT", "ssr"),
]

def gstin_with_check(first14: str) -> str:
    """15th character of a GSTIN (TripJack validates it, error 805)."""
    chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    total = 0
    for i, c in enumerate(first14):
        prod = chars.index(c) * (1 if i % 2 == 0 else 2)
        total += prod // 36 + prod % 36
    return first14 + chars[(36 - total % 36) % 36]


DEFAULT_CONFIG = {
    "_note": "Edit this file, then re-run. Names must look real (TripJack rejects TBA/Test). Used only on TripJack's TEST server. gst.gstNumber must pass TripJack's GSTIN check (use Flyvo's own GSTIN if you have one).",
    "email": "test@flyvo.in",
    "contact": "+919847000000",
    "first_names_m": ["Arjun", "Rahul", "Vikram", "Nikhil", "Sandeep", "Rohit", "Anil", "Suresh", "Manoj", "Deepak", "Karthik", "Faisal", "Imran", "Joseph", "Thomas", "Ajay"],
    "first_names_f": ["Priya", "Anjali", "Neha", "Divya", "Meera", "Sneha", "Kavya", "Fatima", "Aisha", "Maria", "Sunita", "Pooja", "Rekha", "Lakshmi", "Anita", "Nisha"],
    "last_names": ["Nair", "Menon", "Sharma", "Verma", "Iyer", "Pillai", "Khan", "Thomas", "George", "Reddy", "Kumar", "Joshi", "Mehta", "Das", "Singh", "Gupta"],
    "gst": {"gstNumber": gstin_with_check("32ABCDE1234F1Z"), "registeredName": "Flyvo Travel Test", "email": "accounts@flyvo.in",
            "mobile": "9847000000", "address": "Test address, Kochi, Kerala"},
}


# ----------------------------------------------------------------------------- helpers
def case_folder(kind, legs, pax, shape, extra):
    codes = []
    for a, b in legs:
        for c in (a, b):
            if not codes or codes[-1] != c:
                codes.append(c)
    route = "-".join(codes[:2]) if kind in ("oneway", "roundtrip") else "-".join(codes)
    px = "-".join(f"{n}{t}" for n, t in zip(pax, "ACI") if n)
    return f"{route}-{px}-{shape}" + ({"gst": "-GST", "ssr": "-SSR"}.get(extra, ""))


def is_international(legs):
    return any(c not in INDIA for leg in legs for c in leg)


def dump(path: Path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=4, ensure_ascii=False))


class Api:
    """The real TripJack TEST server. post() returns (http_status, parsed_json)."""

    def __init__(self, key, session=None):
        import requests
        self.key, self.s = key.strip(), session or requests.Session()

    def post(self, path, payload):
        r = self.s.post(BASE + path, json=payload, timeout=90,
                        headers={"apikey": self.key, "Content-Type": "application/json"})
        try:
            return r.status_code, r.json()
        except ValueError:
            return r.status_code, {"raw": r.text[:2000]}


def ok(resp):
    return bool(isinstance(resp, dict) and (resp.get("status") or {}).get("success"))


def err_text(resp):
    errs = (resp or {}).get("errors") or []
    return "; ".join(f"{e.get('errCode')}: {e.get('message')}" for e in errs if isinstance(e, dict)) or str((resp or {}).get("status"))


# ----------------------------------------------------------------------------- search / pick
def search_payload(legs, pax, shape, day0, step_days):
    d = dt.date.today() + dt.timedelta(days=day0)
    dates = [d + dt.timedelta(days=i * step_days) for i in range(len(legs))]
    return {"searchQuery": {
        "cabinClass": "ECONOMY",
        "paxInfo": {"ADULT": str(pax[0]), "CHILD": str(pax[1]), "INFANT": str(pax[2])},
        "routeInfos": [{"fromCityOrAirport": {"code": a}, "toCityOrAirport": {"code": b}, "travelDate": x.isoformat()}
                       for (a, b), x in zip(legs, dates)],
        "searchModifiers": {"isDirectFlight": shape == "DIRECT", "isConnectingFlight": shape == "CONNECTING"}}}


def trip_shape(trip, nlegs):
    segs = trip.get("sI") or []
    return "DIRECT" if len(segs) == nlegs and all((s.get("stops") or 0) == 0 for s in segs) else "CONNECTING"


def is_lcc(trip):
    return all(((s.get("fD") or {}).get("aI") or {}).get("isLcc") for s in trip.get("sI") or [])


def fare_total(fare, pax):
    fd, total = fare.get("fd") or {}, 0.0
    for t, n in zip(("ADULT", "CHILD", "INFANT"), pax):
        if n:
            if t not in fd:
                return None
            sr = fd[t].get("sR")
            if t != "INFANT" and sr is not None and sr < n:
                return None
            total += float((fd[t].get("fC") or {}).get("TF") or 0) * n
    return total


def airlines_of(trip):
    return {((s.get("fD") or {}).get("aI") or {}).get("code") for s in trip.get("sI") or []}


def candidates(trips, pax, shape, nlegs, want_ident=("PUBLISHED",), need_lcc=False, excluded=(), avoid=()):
    out = []
    for t in trips:
        if trip_shape(t, nlegs) != shape or (need_lcc and not is_lcc(t)) or (avoid and airlines_of(t) & set(avoid)):
            continue
        for f in t.get("totalPriceList") or []:
            if f.get("fareIdentifier") not in want_ident or f.get("id") in excluded:
                continue
            tot = fare_total(f, pax)
            if tot:
                out.append((tot, t, f))
    return sorted(out, key=lambda x: x[0])


def _end(trip, which):
    segs = trip.get("sI") or []
    if not segs:
        return None
    return ((segs[-1].get("aa") if which == "arr" else segs[0].get("da")) or {}).get("code")


def join_ok(onward_trip, return_trip):
    """The return flight must leave from the airport the onward flight lands at (BOM vs NMI both appear for Mumbai)."""
    a, b = _end(onward_trip, "arr"), _end(return_trip, "dep")
    return not a or not b or a == b


def pick_price_ids(sr, legs, pax, shape, extra, excluded, avoid=()):
    """-> (list of priceIds, description) or (None, why). Applies TripJack's rules for how many priceIds each journey needs."""
    ti = (sr.get("searchResult") or {}).get("tripInfos") or {}
    n = len(legs)
    ident = ("PUBLISHED",)
    if "COMBO" in ti:                                           # international return / multi-city: one id
        c = candidates(ti["COMBO"], pax, shape, n, excluded=excluded, avoid=avoid)
        return ([c[0][2]["id"], ], "combo") if c else (None, f"no {shape} international combination")
    if "ONWARD" in ti and "RETURN" in ti:                       # domestic return: two ids (onward + return)
        if extra == "special":
            on = candidates(ti["ONWARD"], pax, shape, 1, ("SPECIAL_RETURN",), excluded=excluded, avoid=avoid)
            rt = candidates(ti["RETURN"], pax, shape, 1, ("SPECIAL_RETURN",), excluded=excluded, avoid=avoid)
            for _, ot, o in on:
                for _, rtrip, r in rt:
                    if o.get("sri") and o["sri"] in (r.get("msri") or "") and join_ok(ot, rtrip):
                        return [o["id"], r["id"]], "special return"
            return None, "no special-return pair on this date"
        on = candidates(ti["ONWARD"], pax, shape, 1, ident, excluded=excluded, avoid=avoid)
        rt = candidates(ti["RETURN"], pax, shape, 1, ident, excluded=excluded, avoid=avoid)
        for _, ot, o in on[:10]:
            for _, rtrip, r in rt[:10]:
                if join_ok(ot, rtrip):
                    return [o["id"], r["id"]], "published"
        return None, f"no {shape} published fares both ways"
    if "ONWARD" in ti:                                          # one-way
        c = candidates(ti["ONWARD"], pax, shape, 1, ident, need_lcc=(extra == "ssr"), excluded=excluded, avoid=avoid)
        return ([c[0][2]["id"]], "published") if c else (None, f"no {shape}{' LCC' if extra == 'ssr' else ''} fare")
    keys = sorted(ti, key=lambda k: int(k) if str(k).isdigit() else 99)   # domestic multi-city: one id per leg
    if keys and len(keys) == n:
        ids = []
        for k in keys:
            c = candidates(ti[k], pax, shape, 1, ident, excluded=excluded, avoid=avoid)
            if not c:
                return None, f"leg {k}: no {shape} fare"
            ids.append(c[0][2]["id"])
        return ids, "per-leg"
    return None, "unexpected search result shape"


# ----------------------------------------------------------------------------- travellers
def make_travellers(rv, legs, pax, cfg, rnd, intl, extra, ssr):
    last_day = None
    for t in rv.get("tripInfos") or []:
        for s in t.get("sI") or []:
            last_day = max(last_day or "", (s.get("dt") or "")[:10])
    ref = dt.date.fromisoformat(last_day) if last_day else dt.date.today() + dt.timedelta(days=30)
    cond = rv.get("conditions") or {}
    pcs = cond.get("pcs") or {}
    out, used = [], set()
    surname = rnd.choice(cfg["last_names"])
    for ptype, n in zip(("ADULT", "CHILD", "INFANT"), pax):
        for _ in range(n):
            female = rnd.random() < 0.5
            pool = cfg["first_names_f" if female else "first_names_m"]
            while True:
                fn = rnd.choice(pool)
                if fn not in used:
                    used.add(fn)
                    break
            if ptype == "ADULT":
                ti, dob = ("Ms" if female else "Mr"), ref - dt.timedelta(days=365 * rnd.randint(26, 52) + rnd.randint(1, 300))
            elif ptype == "CHILD":
                ti, dob = ("Ms" if female else "Master"), ref - dt.timedelta(days=365 * rnd.randint(5, 10) + rnd.randint(1, 200))
            else:
                ti, dob = ("Ms" if female else "Master"), ref - dt.timedelta(days=rnd.randint(150, 330))
            t = {"ti": ti, "fN": fn, "lN": surname, "pt": ptype, "dob": dob.isoformat()}
            if intl or pcs:
                t.update({"pNum": f"Z{rnd.randint(1000000, 9999999)}", "pNat": "IN",
                          "eD": (ref + dt.timedelta(days=365 * 4)).isoformat(),
                          "pid": (dt.date.today() - dt.timedelta(days=365 * 3)).isoformat()})
            out.append(t)
    if cond.get("ipa"):                                          # PAN rules: 4th letter P (person), 5th = first letter of the surname
        letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"
        for t in out:
            t["pan"] = "".join(rnd.choice(letters) for _ in range(3)) + "P" + t["lN"][0].upper() + f"{rnd.randint(1000, 9999)}" + rnd.choice(letters)
    return out


def pick_ssr(rv, travellers):
    """Baggage (first segment of each journey) + one meal per segment for adults and children. -> amount to add."""
    extra, chosen = 0.0, []
    segs = [s for t in rv.get("tripInfos") or [] for s in t.get("sI") or []]
    for t in travellers:
        if t["pt"] == "INFANT":
            continue
        for i, s in enumerate(segs):
            info = s.get("ssrInfo") or {}
            bag = sorted([b for b in info.get("BAGGAGE") or [] if (b.get("amount") or 0) > 0], key=lambda b: b["amount"])
            meal = sorted(info.get("MEAL") or [], key=lambda m: m.get("amount") or 0)
            if bag and i == 0:
                t.setdefault("ssrBaggageInfos", []).append({"key": s["id"], "code": bag[0]["code"]})
                extra += bag[0]["amount"]
            if meal:
                t.setdefault("ssrMealInfos", []).append({"key": s["id"], "code": meal[-1]["code"] if meal[-1].get("amount") else meal[0]["code"]})
                extra += meal[-1]["amount"] if meal[-1].get("amount") else 0
                chosen.append(meal[-1]["code"])
    return extra


# ----------------------------------------------------------------------------- one booking
def run_case(api, idx, spec, cfg, out_dir, day0, step_days, wait=5.0, log=print, tries=0, avoid=()):
    kind, legs, pax, shape, extra = spec
    folder = case_folder(*spec)
    cdir = out_dir / ZIP_DIR / kind / folder
    rnd = random.Random(f"{idx}-{folder}" + (f"-{tries}" if tries else ""))   # new names on a re-book (same names = duplicate, error 816)
    intl = is_international(legs)
    result = {"case": idx, "folder": f"{kind}/{folder}", "status": "NOT_RUN"}
    for shift in range(0, 8):                                    # try a few later dates if the first has no matching flights
        sreq = search_payload(legs, pax, shape, day0 + shift, step_days)
        code, sres = api.post("/fms/v1/air-search-all", sreq)
        if not ok(sres):
            result["error"] = "search: " + err_text(sres)
            continue
        excluded, ids = set(), None
        for attempt in range(6):                                 # a fare can be gone at review: try the next cheapest
            ids, why = pick_price_ids(sres, legs, pax, shape, extra, excluded, avoid)
            if not ids:
                result["error"] = f"search day+{day0 + shift}: {why}"
                break
            rreq = {"priceIds": ids}
            code, rres = api.post("/fms/v1/review", rreq)
            if ok(rres) and rres.get("bookingId"):
                break
            excluded |= set(ids)
            dump(out_dir / "_failed_attempts" / kind / folder / f"ReviewRequest_day{day0 + shift}_try{attempt + 1}.json", rreq)
            dump(out_dir / "_failed_attempts" / kind / folder / f"ReviewResponse_day{day0 + shift}_try{attempt + 1}.json", rres)
            result["error"] = "review: " + err_text(rres)
            ids = None
        if not ids:
            continue
        dump(cdir / "SearchRequest.json", sreq); dump(cdir / "SearchResponse.json", sres)
        dump(cdir / "ReviewRequest.json", rreq); dump(cdir / "ReviewResponse.json", rres)
        cond = rres.get("conditions") or {}
        tf = float((rres["totalPriceInfo"]["totalFareDetail"]["fC"]).get("TF"))
        trav = make_travellers(rres, legs, pax, cfg, rnd, intl, extra, extra == "ssr")
        ssr_add = pick_ssr(rres, trav) if extra == "ssr" else 0.0
        breq = {"bookingId": rres["bookingId"], "paymentInfos": [{"amount": round(tf + ssr_add, 2)}],
                "travellerInfo": trav,
                "deliveryInfo": {"emails": [cfg["email"]], "contacts": [cfg["contact"]]}}
        if extra == "gst" or (cond.get("gst") or {}).get("igm"):
            breq["gstInfo"] = cfg["gst"]
        code, bres = api.post("/oms/v1/air/book", breq)
        attempts = [(breq, bres)]
        if not ok(bres) and ssr_add and "1015" in err_text(bres):   # amount mismatch: try the review total alone
            breq2 = json.loads(json.dumps(breq)); breq2["paymentInfos"] = [{"amount": tf}]
            code, bres = api.post("/oms/v1/air/book", breq2)
            attempts.append((breq2, bres)); breq = breq2
        for n_, (rq, rs) in enumerate(attempts[:-1], 1):         # failed attempts are kept apart, never in the submission
            dump(out_dir / "_failed_attempts" / kind / folder / f"BookingRequest_try{n_}.json", rq)
            dump(out_dir / "_failed_attempts" / kind / folder / f"BookingResponse_try{n_}.json", rs)
        dump(cdir / "BookingRequest.json", breq); dump(cdir / "BookingResponse.json", bres)
        result.update({"bookingId": rres["bookingId"], "reviewTotal": tf, "alerts": rres.get("alerts")})
        if not ok(bres):
            result.update(status="BOOK_FAILED", error="book: " + err_text(bres))
            return result
        dreq = {"bookingId": rres["bookingId"]}
        status, dres = "PENDING", {}
        time.sleep(wait)                                         # TripJack: call Booking Details after 5 seconds
        for _ in range(12):
            code, dres = api.post("/oms/v1/booking-details", dreq)
            status = ((dres or {}).get("order") or {}).get("status", "NO_ORDER")
            if status not in ("PENDING", "NO_ORDER"):
                break
            time.sleep(10 if wait else 0)
        dump(cdir / "BookingDetailRequest.json", dreq); dump(cdir / "BookingDetailResponse.json", dres)
        pnrs = []
        for t in (dres.get("itemInfos") or {}).get("AIR", {}).get("travellerInfos") or []:
            pnrs += list((t.get("pnrDetails") or {}).values())
        result.update(status=status, pnr=sorted(set(pnrs)), error=None if status == "SUCCESS" else result.get("error"),
                      date=sreq["searchQuery"]["routeInfos"][0]["travelDate"])
        return result
    result["status"] = "NO_FLIGHT"
    return result


# ----------------------------------------------------------------------------- zip / cancel / main
def build_zip(out_dir: Path, manifest):
    good = {m["folder"] for m in manifest.values() if m.get("status") == "SUCCESS"}
    zpath = out_dir / f"{ZIP_DIR}.zip"
    n = 0
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(good):
            for name in FILES:
                p = out_dir / ZIP_DIR / f / f"{name}.json"
                if p.exists():
                    z.write(p, f"{ZIP_DIR}/{f}/{name}.json"); n += 1
    return zpath, len(good), n


def refresh_pending(api, out_dir, manifest, log=print):
    """Ask TripJack again for bookings that were still PENDING; rewrites their BookingDetail files."""
    for key, m in manifest.items():
        if m.get("status") in ("SUCCESS", "BOOK_FAILED", "NO_FLIGHT", "NOT_RUN") or not m.get("bookingId"):
            continue
        dreq = {"bookingId": m["bookingId"]}
        code, dres = api.post("/oms/v1/booking-details", dreq)
        status = ((dres or {}).get("order") or {}).get("status", "NO_ORDER")
        cdir = out_dir / ZIP_DIR / m["folder"]
        dump(cdir / "BookingDetailRequest.json", dreq); dump(cdir / "BookingDetailResponse.json", dres)
        pnrs = []
        for t in (dres.get("itemInfos") or {}).get("AIR", {}).get("travellerInfos") or []:
            pnrs += list((t.get("pnrDetails") or {}).values())
        m.update(status=status, pnr=sorted(set(pnrs)))
        log(f"  {m['folder']}: {status} {', '.join(m['pnr'])}")


def cancel_all(api, out_dir, manifest, log=print):
    for key, m in manifest.items():
        if m.get("status") != "SUCCESS" or m.get("cancelled"):
            continue
        req = {"bookingId": m["bookingId"], "type": "CANCELLATION", "remarks": "UAT certification test booking"}
        code, res = api.post("/oms/v1/air/amendment/submit-amendment", req)
        dump(out_dir / "_cancellations" / m["folder"] / "SubmitAmendmentRequest.json", req)
        dump(out_dir / "_cancellations" / m["folder"] / "SubmitAmendmentResponse.json", res)
        am = (res or {}).get("amendmentId")
        if not am:
            log(f"  {m['folder']}: cancel not accepted: {err_text(res)}")
            continue
        st = "REQUESTED"
        for _ in range(6):
            time.sleep(10)
            code, d = api.post("/oms/v1/air/amendment/amendment-details", {"amendmentId": am})
            st = (d or {}).get("amendmentStatus", st)
            if st not in ("REQUESTED", "PENDING"):
                break
        m["cancelled"] = st
        log(f"  {m['folder']}: cancellation {st}")


def load_key():
    env = (ROOT / ".env").read_text()
    return re.search(r'TRIPJACK_API_KEY\s*=\s*"?([^"\n]+)"?', env).group(1).strip()


def main(argv=None, api=None, out_root=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--only", default="", help="comma list of booking numbers from --list")
    ap.add_argument("--days", type=int, default=21, help="first travel date = today + this many days (default 21)")
    ap.add_argument("--cancel-all", action="store_true")
    ap.add_argument("--rebook", default="", help="book these numbers again with new passenger names (e.g. a booking stuck PENDING)")
    ap.add_argument("--refresh", action="store_true", help="re-check bookings that were still PENDING (no new bookings)")
    ap.add_argument("--yes", action="store_true", help="skip the YES question")
    a = ap.parse_args(argv)
    out_dir = Path(out_root or OUT_ROOT)
    out_dir.mkdir(parents=True, exist_ok=True)
    cfg_path = out_dir / "cert_config.json"
    if not cfg_path.exists():
        dump(cfg_path, DEFAULT_CONFIG)
    cfg = {**DEFAULT_CONFIG, **json.loads(cfg_path.read_text())}
    man_path = out_dir / "manifest.json"
    manifest = json.loads(man_path.read_text()) if man_path.exists() else {}
    todo = list(enumerate(CASES, 1))
    if a.only:
        want = {int(x) for x in a.only.split(",")}
        todo = [t for t in todo if t[0] in want]
    if a.list:
        for i, spec in enumerate(CASES, 1):
            m = manifest.get(str(i), {})
            print(f"{i:2}. {spec[0]:9} {case_folder(*spec):48} {m.get('status', '')}")
        return 0
    if api is None:
        if "apitest" not in BASE:
            sys.exit("Refusing: this script only runs against TripJack's TEST server.")
        api = Api(load_key())
        if not a.yes and input("This makes test bookings on TripJack's TEST server only. Type YES to continue: ").strip() != "YES":
            print("Stopped."); return 0
    wait = 5.0 if isinstance(api, Api) else 0
    if a.refresh:
        refresh_pending(api, out_dir, manifest); dump(man_path, manifest)
        zpath, n_cases, n_files = build_zip(out_dir, manifest)
        print(f"Zip: {zpath} ({n_cases} cases, {n_files} files)."); return 0
    if a.cancel_all:
        cancel_all(api, out_dir, manifest); dump(man_path, manifest); return 0
    if any(m.get("bookingId") and m.get("status") not in ("SUCCESS", "BOOK_FAILED", "NO_FLIGHT", "NOT_RUN") for m in manifest.values()):
        print("Re-checking bookings that were still PENDING ...")
        refresh_pending(api, out_dir, manifest); dump(man_path, manifest)
    rebook = {int(x) for x in a.rebook.split(",") if x.strip()}
    for i in rebook:
        old = manifest.get(str(i), {})
        if old.get("bookingId"):
            old.setdefault("older_bookings", []).append({"bookingId": old["bookingId"], "status": old.get("status")})
            try:                                                 # do not pick the airline whose booking got stuck again
                det = json.loads((out_dir / ZIP_DIR / old["folder"] / "BookingDetailResponse.json").read_text())
                codes = {((s.get("fD") or {}).get("aI") or {}).get("code") for t in det["itemInfos"]["AIR"]["tripInfos"] for s in t["sI"]}
                if old.get("status") not in ("SUCCESS", "BOOK_FAILED"):
                    old["avoid"] = sorted(set(old.get("avoid", [])) | {c for c in codes if c})
            except (OSError, KeyError, ValueError):
                pass
        old.update(status="NOT_RUN", tries=old.get("tries", 0) + 1)
        old.pop("bookingId", None)
        manifest[str(i)] = old
    for i, spec in todo:
        prev = manifest.get(str(i), {})
        if prev.get("status") == "SUCCESS":
            print(f"{i:2}. already done: {case_folder(*spec)}"); continue
        if prev.get("bookingId") and prev.get("status") not in ("BOOK_FAILED", "NO_FLIGHT", "NOT_RUN"):
            print(f"{i:2}. booked but {prev.get('status')}: {case_folder(*spec)} -- run with --refresh to re-check (not booked again)"); continue
        print(f"{i:2}. {spec[0]} {case_folder(*spec)} ...", flush=True)
        m = run_case(api, i, spec, cfg, out_dir, a.days, 5 if spec[0] == "roundtrip" else 3, wait=wait,
                     tries=manifest.get(str(i), {}).get("tries", 0), avoid=manifest.get(str(i), {}).get("avoid", ()))
        for k in ("tries", "older_bookings", "avoid"):
            if k in manifest.get(str(i), {}):
                m[k] = manifest[str(i)][k]
        manifest[str(i)] = m
        dump(man_path, manifest)
        print(f"    -> {m['status']}" + (f"  PNR {', '.join(m.get('pnr') or [])}  booking {m.get('bookingId')}  Rs {m.get('reviewTotal')}" if m['status'] == 'SUCCESS' else f"  {m.get('error')}"), flush=True)
    zpath, n_cases, n_files = build_zip(out_dir, manifest)
    done = sum(1 for m in manifest.values() if m.get("status") == "SUCCESS")
    print(f"\n{done} of {len(CASES)} bookings succeeded. Zip: {zpath} ({n_cases} cases, {n_files} files).")
    print("Next: email the zip to apitechsupport@tripjack.com. When TripJack has signed off, run with --cancel-all.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
