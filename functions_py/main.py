"""Flyvis fare service (Python Cloud Functions, codebase "fares").

GET /fareSearch?from=COK&to=DXB&date=2026-12-10[&adults=1][&mode=list|price|review]
checkBookingFare (callable, admins): the booking panel's "Check current fare" button (fare_check.py); read-only, reuses saved TripJack fares.
bookingEngine (every 15 minutes): step 5, books paid bookings (booking_runner.py); off until switched on.
GET /routePriceHistory?from=COK&to=DXB&date=2026-12-10[&carrier=IX][&current=12970]  price-history chart (review screen)
GET /fareVerdict?from=COK&to=DXB&date=2026-12-10&current=12970                       admin fare verdict
  Both read Google's fare history that the Mac uploads (google_history.py); same replies as server.py on the Mac.
  mode=list  (default) the results page: every economy flight, saved fares up to 6 h old, else one TripJack search
  mode=price the date row, when a customer taps a date: cheapest fare only, saved fares up to 24 h old
Prices include Flyvo's markup (rules from the admin Markup page, Firestore system_settings/markup; see markup.py).
The fare check's rules follow the admin "Fare rules" page (system_settings/fare_policies; see policy.py).

Secrets / settings (set by Zaid before deploying):
  firebase functions:secrets:set TRIPJACK_API_KEY
  TRIPJACK_BASE_URL  (default: TripJack's test server)
  RATE_SALT          any random text, used to anonymise visitor IPs for the per-visitor limit
"""
from __future__ import annotations

import json
from datetime import datetime
from firebase_admin import firestore, initialize_app
from firebase_functions import https_fn, options, params, scheduler_fn

import booking_runner
import fare_api
import fare_cache
import fare_check
import google_history
import markup
import policy
import tripjack

initialize_app()

TRIPJACK_API_KEY = params.SecretParam("TRIPJACK_API_KEY")
TRIPJACK_BASE_URL = params.StringParam("TRIPJACK_BASE_URL", default=tripjack.TEST_BASE_URL)
RATE_SALT = params.StringParam("RATE_SALT", default="flyvis")

ALLOWED_ORIGINS = ["https://fly-s-8baec.web.app", "https://fly-s-8baec.firebaseapp.com",
                   "http://localhost:8080", "http://127.0.0.1:8080"]
IST = fare_api.IST
validate = fare_api.validate


RULES_TTL_S = 60   # a markup or fare-rule change reaches customers within a minute
_SETTINGS = {}


def _admin_rules(db, doc_id: str, clean) -> list:
    """system_settings/{doc_id}.rules, cleaned, re-read at most once a minute per server instance."""
    import time
    c = _SETTINGS.setdefault(doc_id, {"at": 0.0, "rules": []})
    if time.time() - c["at"] > RULES_TTL_S:
        try:
            doc = db.collection("system_settings").document(doc_id).get()
            c["rules"] = clean(((doc.to_dict() or {}) if doc.exists else {}).get("rules") or [])
        except Exception as exc:   # keep the last rules we had
            print(json.dumps({"adminRulesError": doc_id, "error": type(exc).__name__}))
        c["at"] = time.time()
    return c["rules"]


def markup_rules(db) -> list:
    return _admin_rules(db, "markup", markup.clean_rules)


def fare_policies(db) -> list:
    return _admin_rules(db, "fare_policies", policy.clean_rules)


def _bad(msg: str, code: int = 400) -> https_fn.Response:
    return https_fn.Response(json.dumps({"status": "error", "message": msg}), status=code, mimetype="application/json")


@https_fn.on_request(
    region="asia-south1",
    secrets=[TRIPJACK_API_KEY],
    memory=options.MemoryOption.MB_256,
    timeout_sec=60,
    max_instances=10,
    cors=options.CorsOptions(cors_origins=ALLOWED_ORIGINS, cors_methods=["get"]),
)
def fareSearch(req: https_fn.Request) -> https_fn.Response:
    if req.method != "GET":
        return _bad("Use GET.", 405)
    q, err = validate(req.args)
    if not q:
        return _bad(err)

    db = firestore.client()
    store = fare_cache.FirestoreStore(db)
    ip = (req.headers.get("X-Forwarded-For") or req.remote_addr or "").split(",")[0].strip()
    status, body = fare_api.run(store, q, TRIPJACK_API_KEY.value, TRIPJACK_BASE_URL.value,
                                fare_cache.visitor_hash(ip, RATE_SALT.value) if ip else None, rules=markup_rules(db), policies=fare_policies(db))
    resp = https_fn.Response(json.dumps(body, default=str), status=status, mimetype="application/json")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@scheduler_fn.on_schedule(
    schedule="every 15 minutes",
    timezone=scheduler_fn.Timezone("Asia/Kolkata"),
    region="asia-south1",
    secrets=[TRIPJACK_API_KEY],
    memory=options.MemoryOption.MB_512,
    timeout_sec=540,
    max_instances=1,
)
def bookingEngine(event: scheduler_fn.ScheduledEvent) -> None:
    """Step 5: check seats and book paid bookings (see booking_runner.py). Off until
    system_settings/booking_engine.enabled is true."""
    db = firestore.client()
    runner = booking_runner.Runner(booking_runner.FirestoreBookings(db), fare_cache.FirestoreStore(db),
                                   TRIPJACK_API_KEY.value, TRIPJACK_BASE_URL.value,
                                   google=google_history.FirestoreHistory(db))
    result = runner.run()
    print(json.dumps({"bookingEngine": result}, default=str)[:4000])


def _history_reply(body) -> https_fn.Response:
    resp = https_fn.Response(json.dumps(body), status=200, mimetype="application/json")
    # The uploaded history changes a few times a day at most: let Firebase Hosting's CDN serve repeats.
    # While a fresh copy has been asked for, keep repeats short so the full chart shows up soon after the Mac uploads it.
    resp.headers["Cache-Control"] = ("public, max-age=60, s-maxage=120" if body.get("refresh")
                                     else "public, max-age=300, s-maxage=900")
    return resp


@https_fn.on_request(
    region="asia-south1",
    memory=options.MemoryOption.MB_256,
    timeout_sec=20,
    max_instances=5,
    cors=options.CorsOptions(cors_origins=ALLOWED_ORIGINS, cors_methods=["get"]),
)
def routePriceHistory(req: https_fn.Request) -> https_fn.Response:
    """/api/route-price-history: Google's recorded prices for the route (chart on the review screen)."""
    if req.method != "GET":
        return _bad("Use GET.", 405)
    a = req.args
    try:
        db = firestore.client()
        body = google_history.route_history(google_history.FirestoreHistory(db), a.get("from", ""), a.get("to", ""),
                                            a.get("date", ""), a.get("carrier", ""), a.get("current", ""),
                                            datetime.now(IST).date())
        if body.get("refresh"):    # gap or no history for this date: the Mac fetches it within minutes (26 Nov 2026)
            try:
                google_history.request_refresh(db, body["route"].split("-")[0], body["route"].split("-")[1],
                                               body["departure_date"], datetime.now(IST))
                body["refresh_requested"] = True
            except Exception as exc:
                print(json.dumps({"historyRequestError": type(exc).__name__}))
    except Exception as exc:   # the chart is optional: an empty history, never an error page
        print(json.dumps({"routePriceHistoryError": type(exc).__name__}))
        body = {"status": "success", "route": "", "carrier": "", "departure_date": "", "currency": "INR",
                "source": "google_history", "days": []}
    return _history_reply(body)


@https_fn.on_request(
    region="asia-south1",
    memory=options.MemoryOption.MB_256,
    timeout_sec=20,
    max_instances=5,
    cors=options.CorsOptions(cors_origins=ALLOWED_ORIGINS, cors_methods=["get"]),
)
def fareVerdict(req: https_fn.Request) -> https_fn.Response:
    """/api/fare-verdict: book-now-or-wait reading from Google's recorded prices (a plain rule, not a prediction)."""
    if req.method != "GET":
        return _bad("Use GET.", 405)
    a = req.args
    try:
        body = google_history.verdict(google_history.FirestoreHistory(firestore.client()), a.get("from", "").strip().upper(),
                                      a.get("to", "").strip().upper(), a.get("date", "").strip(), a.get("current", "0").strip())
    except Exception as exc:
        print(json.dumps({"fareVerdictError": type(exc).__name__}))
        body = {"status": "unavailable", "reason": "error"}
    return _history_reply(body)


def _require_admin(req: "https_fn.CallableRequest", db) -> str:
    """Signed in with a verified email that is an Active admin (same test as the Firestore rules). Returns the email."""
    tok = (req.auth.token if req.auth else None) or {}
    email = str(tok.get("email") or "").strip().lower()
    if not req.auth or not email:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.UNAUTHENTICATED, "Sign in first.")
    snap = db.collection("admin_users").document(email).get() if tok.get("email_verified") else None
    if not snap or not snap.exists or (snap.to_dict() or {}).get("status") != "Active":
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.PERMISSION_DENIED, "Only active admins can check fares.")
    return email


@https_fn.on_call(
    region="asia-south1",
    secrets=[TRIPJACK_API_KEY],
    memory=options.MemoryOption.MB_256,
    timeout_sec=60,
    max_instances=3,
)
def checkBookingFare(req: https_fn.CallableRequest):
    """Admin booking panel -> "Check current fare". Read-only; the answer is also kept in
    flight_bookings/{id}/fare_checks (admins only) so the panel can show the last checks."""
    import re
    db = firestore.client()
    email = _require_admin(req, db)
    bid = str((req.data or {}).get("bookingId") or "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", bid):
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, "Unknown booking.")
    ref = db.collection("flight_bookings").document(bid)
    snap = ref.get()
    if not snap.exists:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.NOT_FOUND, "That booking wasn't found.")
    import time
    last = list(ref.collection("fare_checks").order_by("at", direction=firestore.Query.DESCENDING).limit(1).stream())
    if last and time.time() - float((last[0].to_dict() or {}).get("at") or 0) < fare_check.COOLDOWN_S:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.RESOURCE_EXHAUSTED, "That was just checked. Give it a few seconds.")
    money = ref.collection("team").document("money").get()   # team-only: the Price at payment (price_at_payment.py)
    booking = {**(snap.to_dict() or {}), **((money.to_dict() or {}) if money.exists else {})}
    result = fare_check.check(booking, fare_cache.FirestoreStore(db), TRIPJACK_API_KEY.value, TRIPJACK_BASE_URL.value)
    result["at"] = time.time()
    result["by"] = email
    ref.collection("fare_checks").add(result)
    return result
