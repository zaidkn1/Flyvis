"""Saved fares: one TripJack search per route + date, shared by every customer for a few hours.

Firestore layout (all closed to browsers by the catch-all rule in firestore.rules; only this backend reads them):
  fare_cache/{COK-DXB_2026-12-10_1A}
      status: "ready" | "fetching" | "error"
      fetchedAt: epoch seconds          flights: [...]  (trimmed offers, cheapest first)
      fetchingUntil: epoch seconds      expireAt: timestamp (Firestore TTL policy deletes old docs)
  tripjack_usage/{2026-12-01}           looks, looksByReason.<reason>, bookings (added by the booking engine)
  fare_rate_limits/{ip-hash_2026120112} n  (fresh TripJack searches started per visitor per hour)
  fare_history/{COK-DXB_2026-12-10}     lows.{2026-11-07}: the day's cheapest fare per adult seen in our TripJack searches
                                        (any party size), used by the booking engine's wait model (Challenger C)
  fare_snapshots/{COK-DXB_2026-12-10_1A_20261107T15}
                                        every flight's fare-class ladder (fare type, price per adult, seats left,
                                        check-in kg, refundable) from one fresh TripJack search: training data for
                                        a future exact-flight wait model (upgrade 1, Nov 2026). No TripJack IDs.
  fare_reviews/{hash}                   TripJack review of one chosen fare (latest price, rules, bookingId), reused
                                        for REVIEW_MAX_AGE_S so reopening the same flight doesn't call TripJack again
  fare_quotes/{random id}               what one fare check told the customer: TripJack cost + Flyvo markup + price
                                        shown (8 Nov 2026). The booking keeps only the id (lockedFare.quoteId); the
                                        booking engine copies cost + markup onto the booking so price drops / rises
                                        after payment are measured against TripJack's cost, not the marked-up price.
"""
from __future__ import annotations

import hashlib
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional, Protocol

from pax import Pax

LIST_MAX_AGE_S = 6 * 3600          # results page: saved fares younger than this are reused
PRICE_MAX_AGE_S = 24 * 3600        # date-row price on tap: any search from the last day is fine
LEASE_S = 45                       # how long one request may hold the "fetching" claim
WAIT_FOR_OTHER_S = 12              # how long a second visitor waits for the first one's search
KEEP_DOC_S = 3 * 24 * 3600         # Firestore TTL deletes saved fares after this
FRESH_SEARCHES_PER_VISITOR_HOUR = 20
REVIEW_MAX_AGE_S = 10 * 60         # TripJack's review session lasts 30 min; reuse a review for 10
QUOTE_KEEP_DAYS = 400


def _party_fields(adults: Any) -> Dict[str, Any]:
    p = Pax.of(adults)
    return {"adults": p.adults, "children": p.children, "infants": p.infants}


def cache_id(origin: str, destination: str, date: str, adults: Any) -> str:
    """`adults` is a count of adults or a Pax. Adults only keeps the old id (e.g. 2A); children / infants add C / I."""
    return f"{origin.upper()}-{destination.upper()}_{date}_{Pax.of(adults).tag}"


class Store(Protocol):
    def get(self, doc_id: str) -> Optional[Dict[str, Any]]: ...
    def try_claim(self, doc_id: str, now: float, lease_s: int, max_age_s: int) -> bool: ...
    def save_ready(self, doc_id: str, data: Dict[str, Any]) -> None: ...
    def save_error(self, doc_id: str, now: float, message: str) -> None: ...
    def count_look(self, day: str, reason: str) -> None: ...
    def hit_rate_limit(self, visitor_key: str, limit: int) -> bool: ...
    def get_review(self, review_id: str) -> Optional[Dict[str, Any]]: ...
    def save_review(self, review_id: str, data: Dict[str, Any]) -> None: ...
    def count_review(self, day: str) -> None: ...
    def record_daily_low(self, history_id: str, day: str, price: float) -> None: ...
    def daily_lows(self, history_id: str) -> Dict[str, float]: ...
    def record_snapshot(self, snapshot_id: str, data: Dict[str, Any]) -> None: ...


@dataclass
class Result:
    status: str                      # "ok" | "busy" | "limited" | "error"
    source: str = ""                 # "saved" | "fresh"
    fetched_at: Optional[float] = None
    flights: List[Dict[str, Any]] = field(default_factory=list)
    message: str = ""


def _fresh(doc: Optional[Dict[str, Any]], now: float, max_age_s: int) -> bool:
    return bool(doc and doc.get("status") == "ready" and doc.get("fetchedAt") and now - float(doc["fetchedAt"]) <= max_age_s)


def get_fares(store: Store, origin: str, destination: str, date: str, adults: Any,
              fetch: Callable[[], List[Dict[str, Any]]], *, reason: str = "list", max_age_s: int = LIST_MAX_AGE_S,
              visitor_key: Optional[str] = None, clock: Callable[[], float] = time.time,
              sleep: Callable[[float], None] = time.sleep) -> Result:
    """Return saved fares if fresh enough; otherwise run ONE TripJack search (fetch) and save it.

    If another request is already searching the same route + date, wait for its result instead of
    spending a second search.
    """
    doc_id = cache_id(origin, destination, date, adults)
    now = clock()
    doc = store.get(doc_id)
    if _fresh(doc, now, max_age_s):
        return Result("ok", "saved", doc["fetchedAt"], doc.get("flights") or [])

    if visitor_key and store.hit_rate_limit(visitor_key, FRESH_SEARCHES_PER_VISITOR_HOUR):
        if doc and doc.get("status") == "ready":          # serve what we have rather than nothing
            return Result("ok", "saved", doc.get("fetchedAt"), doc.get("flights") or [])
        return Result("limited", message="Too many new searches from this device. Please try again in a little while.")

    if not store.try_claim(doc_id, now, LEASE_S, max_age_s):
        # someone else is searching this route + date right now: wait for their result
        deadline = now + WAIT_FOR_OTHER_S
        while clock() < deadline:
            sleep(0.8)
            doc = store.get(doc_id)
            if _fresh(doc, clock(), max_age_s):
                return Result("ok", "saved", doc["fetchedAt"], doc.get("flights") or [])
            if doc and doc.get("status") == "error":
                break
        return Result("busy", message="Still fetching fares for this date. Please try again in a moment.")

    store.count_look(datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m-%d"), reason)
    try:
        flights = fetch()
    except Exception as exc:  # TripJack down / bad reply: release the claim so the next visitor can retry
        if doc and doc.get("status") == "ready" and doc.get("flights"):
            store.save_ready(doc_id, {**doc, "fetchingUntil": 0})      # keep the older saved fares
            return Result("ok", "saved", doc.get("fetchedAt"), doc["flights"], message="stale")
        store.save_error(doc_id, clock(), str(exc)[:300])
        return Result("error", message="Live fares aren't available right now.")

    done = clock()
    try:   # daily price history for the wait model; never let it break a search
        low = cheapest_per_adult(flights)
        if low is not None:
            store.record_daily_low(history_id(origin, destination, date),
                                   datetime.fromtimestamp(done, timezone(timedelta(hours=5, minutes=30))).strftime("%Y-%m-%d"), low)
    except Exception:
        pass
    try:   # fare-class ladder of every flight, for the future exact-flight model; never let it break a search
        sid, snap = snapshot(origin, destination, date, adults, flights, done)
        if snap["flights"]:
            store.record_snapshot(sid, snap)
    except Exception:
        pass
    store.save_ready(doc_id, {
        "status": "ready", "origin": origin.upper(), "destination": destination.upper(), "date": date, **_party_fields(adults),
        "fetchedAt": done, "flights": flights, "fetchingUntil": 0,
        "expireAt": datetime.fromtimestamp(done + KEEP_DOC_S, timezone.utc),
    })
    return Result("ok", "fresh", done, flights)


def review_id(origin: str, destination: str, date: str, adults: Any, flight_key: str, fare_name: Any, checkin_text: Any) -> str:
    raw = f"{origin.upper()}|{destination.upper()}|{date}|{Pax.of(adults).key}|{flight_key}|{fare_name}|{checkin_text}"
    return hashlib.sha256(raw.encode()).hexdigest()[:32]


def history_id(origin: str, destination: str, date: str) -> str:
    return f"{origin.upper()}-{destination.upper()}_{date}"


def cheapest_per_adult(flights: List[Dict[str, Any]]) -> Optional[float]:
    vals = [((f.get("fare") or {}).get("perAdult")) for f in flights or [] if isinstance(f, dict) and isinstance(f.get("fare"), dict)]
    vals = [float(v) for v in vals if isinstance(v, (int, float)) and v > 0]
    return min(vals) if vals else None


IST = timezone(timedelta(hours=5, minutes=30))
SNAPSHOT_KEEP_DAYS = 400


def snapshot(origin: str, destination: str, date: str, adults: Any, flights: List[Dict[str, Any]], at: float) -> (str, Dict[str, Any]):
    """Compact record of every flight's fare classes from one search (cheapest fare first per flight)."""
    when = datetime.fromtimestamp(at, IST)
    rows = []
    for f in flights or []:
        if not isinstance(f, dict) or not f.get("key"):
            continue
        fares = []
        for x in f.get("fares") or []:
            if not isinstance(x, dict):
                continue
            ck = ((x.get("baggage") or {}).get("checkin") or {}).get("kg")
            fares.append({"n": x.get("fareName"), "p": x.get("perAdult"), "s": x.get("seatsLeft"), "kg": ck, "r": x.get("refundable")})
        if fares:
            rows.append({"k": f["key"], "al": f.get("airlineCode"), "st": f.get("stops"), "dur": f.get("durationMin"), "f": fares})
    try:
        lead = (datetime.fromisoformat(date).date() - when.date()).days
    except ValueError:
        lead = None
    sid = f"{cache_id(origin, destination, date, adults)}_{when.strftime('%Y%m%dT%H')}"
    return sid, {"origin": origin.upper(), "destination": destination.upper(), "date": date, **_party_fields(adults),
                 "day": when.strftime("%Y-%m-%d"), "leadDays": lead, "fetchedAt": at, "flightCount": len(rows), "flights": rows,
                 "expireAt": datetime.fromtimestamp(at + SNAPSHOT_KEEP_DAYS * 86400, timezone.utc)}


def visitor_hash(ip: str, salt: str) -> str:
    return hashlib.sha256(f"{salt}|{ip}".encode()).hexdigest()[:20]


# ---------------------------------------------------------------------------
# Firestore implementation
# ---------------------------------------------------------------------------
class FirestoreStore:
    def __init__(self, db: Any):
        from google.cloud import firestore  # type: ignore
        self._fs = firestore
        self.db = db
        self.col = db.collection("fare_cache")

    def get(self, doc_id: str) -> Optional[Dict[str, Any]]:
        snap = self.col.document(doc_id).get()
        return snap.to_dict() if snap.exists else None

    def try_claim(self, doc_id: str, now: float, lease_s: int, max_age_s: int) -> bool:
        ref = self.col.document(doc_id)
        fs = self._fs

        @fs.transactional
        def claim(tx) -> bool:
            snap = ref.get(transaction=tx)
            d = snap.to_dict() if snap.exists else {}
            if d.get("status") == "fetching" and float(d.get("fetchingUntil") or 0) > now:
                return False
            if _fresh(d, now, max_age_s):
                return False
            tx.set(ref, {"status": "fetching", "fetchingUntil": now + lease_s,
                         "expireAt": datetime.fromtimestamp(now + KEEP_DOC_S, timezone.utc)}, merge=True)
            return True

        return claim(self.db.transaction())

    def save_ready(self, doc_id: str, data: Dict[str, Any]) -> None:
        self.col.document(doc_id).set(data)

    def save_error(self, doc_id: str, now: float, message: str) -> None:
        self.col.document(doc_id).set({"status": "error", "fetchingUntil": 0, "errorAt": now, "error": message}, merge=True)

    def count_look(self, day: str, reason: str) -> None:
        inc = self._fs.Increment(1)
        self.db.collection("tripjack_usage").document(day).set({"looks": inc, "looksByReason": {reason: inc}}, merge=True)

    def hit_rate_limit(self, visitor_key: str, limit: int) -> bool:
        hour = datetime.now(timezone.utc).strftime("%Y%m%d%H")
        ref = self.db.collection("fare_rate_limits").document(f"{visitor_key}_{hour}")
        fs = self._fs

        @fs.transactional
        def bump(tx) -> bool:
            snap = ref.get(transaction=tx)
            n = int((snap.to_dict() or {}).get("n", 0)) if snap.exists else 0
            if n >= limit:
                return True
            tx.set(ref, {"n": n + 1, "expireAt": datetime.now(timezone.utc) + timedelta(hours=2)}, merge=True)
            return False

        return bump(self.db.transaction())

    def get_review(self, review_id: str) -> Optional[Dict[str, Any]]:
        snap = self.db.collection("fare_reviews").document(review_id).get()
        return snap.to_dict() if snap.exists else None

    def save_review(self, review_id: str, data: Dict[str, Any]) -> None:
        self.db.collection("fare_reviews").document(review_id).set(
            {**data, "expireAt": datetime.now(timezone.utc) + timedelta(hours=6)})

    def save_quote(self, quote_id: str, data: Dict[str, Any]) -> None:
        self.db.collection("fare_quotes").document(quote_id).set(
            {**data, "expireAt": datetime.now(timezone.utc) + timedelta(days=QUOTE_KEEP_DAYS)})

    def get_quote(self, quote_id: str) -> Optional[Dict[str, Any]]:
        snap = self.db.collection("fare_quotes").document(quote_id).get()
        return snap.to_dict() if snap.exists else None

    def count_review(self, day: str) -> None:
        self.db.collection("tripjack_usage").document(day).set({"reviews": self._fs.Increment(1)}, merge=True)

    def record_daily_low(self, history_id: str, day: str, price: float) -> None:
        ref = self.db.collection("fare_history").document(history_id)
        fs = self._fs

        @fs.transactional
        def keep_min(tx):
            snap = ref.get(transaction=tx)
            cur = ((snap.to_dict() or {}).get("lows") or {}).get(day) if snap.exists else None
            if cur is None or price < float(cur):
                tx.set(ref, {"lows": {day: round(price, 2)}, "updatedAt": datetime.now(timezone.utc),
                             "expireAt": datetime.now(timezone.utc) + timedelta(days=400)}, merge=True)

        keep_min(self.db.transaction())

    def daily_lows(self, history_id: str) -> Dict[str, float]:
        snap = self.db.collection("fare_history").document(history_id).get()
        return dict(((snap.to_dict() or {}).get("lows") or {})) if snap.exists else {}

    def record_snapshot(self, snapshot_id: str, data: Dict[str, Any]) -> None:
        self.db.collection("fare_snapshots").document(snapshot_id).set(data)


class MemoryStore:
    """In-memory store with the same behaviour, used by the tests."""

    def __init__(self) -> None:
        self.docs: Dict[str, Dict[str, Any]] = {}
        self.usage: Dict[str, Dict[str, int]] = {}
        self.rate: Dict[str, int] = {}
        self.reviews: Dict[str, Dict[str, Any]] = {}
        self.history: Dict[str, Dict[str, float]] = {}
        self.snapshots: Dict[str, Dict[str, Any]] = {}
        self.quotes: Dict[str, Dict[str, Any]] = {}

    def save_quote(self, quote_id, data):
        self.quotes[quote_id] = dict(data)

    def get_quote(self, quote_id):
        d = self.quotes.get(quote_id)
        return dict(d) if d else None

    def get(self, doc_id):
        d = self.docs.get(doc_id)
        return dict(d) if d else None

    def try_claim(self, doc_id, now, lease_s, max_age_s):
        d = self.docs.get(doc_id, {})
        if d.get("status") == "fetching" and float(d.get("fetchingUntil") or 0) > now:
            return False
        if _fresh(d, now, max_age_s):
            return False
        self.docs[doc_id] = {**d, "status": "fetching", "fetchingUntil": now + lease_s}
        return True

    def save_ready(self, doc_id, data):
        self.docs[doc_id] = dict(data)

    def save_error(self, doc_id, now, message):
        self.docs[doc_id] = {**self.docs.get(doc_id, {}), "status": "error", "fetchingUntil": 0, "error": message}

    def count_look(self, day, reason):
        u = self.usage.setdefault(day, {"looks": 0})
        u["looks"] += 1
        u[reason] = u.get(reason, 0) + 1

    def hit_rate_limit(self, visitor_key, limit):
        n = self.rate.get(visitor_key, 0)
        if n >= limit:
            return True
        self.rate[visitor_key] = n + 1
        return False

    def get_review(self, review_id):
        d = self.reviews.get(review_id)
        return dict(d) if d else None

    def save_review(self, review_id, data):
        self.reviews[review_id] = dict(data)

    def count_review(self, day):
        u = self.usage.setdefault(day, {"looks": 0})
        u["reviews"] = u.get("reviews", 0) + 1

    def record_daily_low(self, history_id, day, price):
        lows = self.history.setdefault(history_id, {})
        if day not in lows or price < lows[day]:
            lows[day] = round(price, 2)

    def daily_lows(self, history_id):
        return dict(self.history.get(history_id, {}))

    def record_snapshot(self, snapshot_id, data):
        self.snapshots[snapshot_id] = dict(data)
