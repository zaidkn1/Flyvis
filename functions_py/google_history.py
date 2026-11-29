"""Google fare history uploaded from Zaid's Mac (10 Nov 2026).

The Google Flights collector keeps running on the Mac (never on Google Cloud: scraping from Google's own
servers gets blocked and would put the Firebase project at risk). After each run,
flight_ml_collector/upload_google_history.py copies a small summary into Firestore. The functions here only read it.

Firestore (written only by the uploader's service account; browsers have no access):
  google_history/{COK-DXB_2026-12-10}   one route + departure date
      lows.{2026-11-07}: Google's daily price for that departure (its ~60-day price-history graph, latest reading per
                         day): the same series the Challenger C wait model was trained on
      searched.{2026-11-07}: [cheapest fare with at most 1 stop seen in our own collector searches that day, searches]
      expireAt: departure + 30 days (Firestore TTL)
  google_history_airline/{COK-DXB_2026-12-10_EK}   the same departure, one airline (15 Nov 2026)
      lows.{2026-11-07}: that airline's daily price graph (Google's graph for a search filtered to the airline); a
                         customer's flight follows its own airline's cheapest fare far better than the route's cheapest
      expireAt: departure + 30 days (Firestore TTL)
  google_routes/{COK-DXB}               the route across all departure dates
      days.{2026-11-07}: [cheapest fare that day over every departure date, searches]

These are Google's public prices, not TripJack's: they are used for the price-history chart, the admin fare verdict and
as the wait model's fallback price series. They are never shown or used as a price a customer pays.
"""
from __future__ import annotations

import math
import re
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

CODE = re.compile(r"^[A-Z]{3}$")
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MAX_FARE = 10_000_000


def history_id(origin: str, destination: str, departure: str) -> str:
    return f"{origin}-{destination}_{departure}"


def route_id(origin: str, destination: str) -> str:
    return f"{origin}-{destination}"


AIRLINE = re.compile(r"^[A-Z0-9]{2}$")
_FLIGHT_NO = re.compile(r"^\s*([A-Z0-9]{2})\s*\d")


def airline_history_id(origin: str, destination: str, departure: str, airline: str) -> str:
    return f"{origin}-{destination}_{departure}_{airline}"


def airline_of(flight_numbers) -> Optional[str]:
    """'EK 512' / 'EK512' / ['6E 1234', '6E 99'] -> 'EK' / '6E' (the locked fare's flight numbers); None if unreadable."""
    if isinstance(flight_numbers, str):
        flight_numbers = [flight_numbers]
    for fn in flight_numbers or []:
        m = _FLIGHT_NO.match(str(fn).upper())
        if m:
            return m.group(1)
    return None


# -- stores ------------------------------------------------------------------------------------------------------------
class FirestoreHistory:
    def __init__(self, db) -> None:
        self.db = db

    def departures(self, origin: str, destination: str, days: List[str]) -> Dict[str, Dict[str, Any]]:
        refs = [self.db.collection("google_history").document(history_id(origin, destination, d)) for d in days]
        out = {}
        for snap in self.db.get_all(refs):
            if snap.exists:
                out[snap.id.rsplit("_", 1)[1]] = snap.to_dict() or {}
        return out

    def airline_departure(self, origin: str, destination: str, departure: str, airline: str) -> Dict[str, Any]:
        snap = self.db.collection("google_history_airline").document(
            airline_history_id(origin, destination, departure, airline)).get()
        return (snap.to_dict() or {}) if snap.exists else {}

    def route(self, origin: str, destination: str) -> Dict[str, Any]:
        snap = self.db.collection("google_routes").document(route_id(origin, destination)).get()
        return (snap.to_dict() or {}) if snap.exists else {}


class MemoryHistory:
    """Same reads from plain dicts, for the tests."""

    def __init__(self, departures: Optional[Dict[str, Dict[str, Any]]] = None, routes: Optional[Dict[str, Dict[str, Any]]] = None,
                 airlines: Optional[Dict[str, Dict[str, Any]]] = None):
        self.deps, self.routes, self.airlines = departures or {}, routes or {}, airlines or {}

    def airline_departure(self, origin, destination, departure, airline):
        return self.airlines.get(airline_history_id(origin, destination, departure, airline), {})

    def departures(self, origin, destination, days):
        return {d: self.deps[history_id(origin, destination, d)] for d in days if history_id(origin, destination, d) in self.deps}

    def route(self, origin, destination):
        return self.routes.get(route_id(origin, destination), {})


# -- helpers -----------------------------------------------------------------------------------------------------------
def _price(v) -> Optional[float]:
    try:
        p = float(v)
    except (TypeError, ValueError):
        return None
    return p if 0 < p < MAX_FARE and math.isfinite(p) else None


def daily(doc: Dict[str, Any]) -> Dict[str, Tuple[float, int]]:
    """One departure's prices per day: cheapest of Google's graph and our own searches, with how many readings."""
    out: Dict[str, Tuple[float, int]] = {}

    def add(day, price, n):
        if not DAY.match(str(day)):
            return
        p = _price(price)
        if p is None:
            return
        if day in out:
            out[day] = (min(out[day][0], p), out[day][1] + n)
        else:
            out[day] = (p, n)

    for day, price in (doc.get("lows") or {}).items():
        add(day, price, 1)
    for day, val in (doc.get("searched") or {}).items():
        if isinstance(val, (list, tuple)) and val:
            add(day, val[0], int(val[1]) if len(val) > 1 and isinstance(val[1], (int, float)) and val[1] > 0 else 1)
    return out


def _merge(docs: List[Dict[str, Any]]) -> List[Tuple[str, float, int]]:
    merged: Dict[str, Tuple[float, int]] = {}
    for doc in docs:
        for day, (p, n) in daily(doc).items():
            merged[day] = (min(merged[day][0], p), merged[day][1] + n) if day in merged else (p, n)
    return [(d, p, n) for d, (p, n) in sorted(merged.items())]


def model_lows(store, origin: str, destination: str, departure: str) -> Dict[str, float]:
    """Google's daily price series for one departure: exactly what the wait model was trained on."""
    doc = store.departures(origin, destination, [departure]).get(departure) or {}
    return {d: p for d, v in (doc.get("lows") or {}).items() if DAY.match(str(d)) and (p := _price(v)) is not None}


def airline_lows(store, origin: str, destination: str, departure: str, airline: str) -> Dict[str, float]:
    """One airline's daily price series for one departure (Google's graph for a search filtered to that airline)."""
    if not AIRLINE.match(airline or "") or not hasattr(store, "airline_departure"):
        return {}
    doc = store.airline_departure(origin, destination, departure, airline) or {}
    return {d: p for d, v in (doc.get("lows") or {}).items() if DAY.match(str(d)) and (p := _price(v)) is not None}


# -- fare verdict (admin): same rule as server.py's fare_verdict ----------------------------------------------------------
def verdict(store, origin: str, destination: str, departure: str, current_fare) -> Dict[str, Any]:
    if not (CODE.match(origin or "") and CODE.match(destination or "")):
        return {"status": "unavailable", "reason": "invalid_input"}
    try:
        dep = date.fromisoformat(departure)
        current = float(current_fare)
    except Exception:
        return {"status": "unavailable", "reason": "invalid_input"}
    if not (0 < current < MAX_FARE):
        return {"status": "unavailable", "reason": "no_data"}
    days = [(dep + timedelta(days=k)).isoformat() for k in range(-7, 8)]
    docs = store.departures(origin, destination, days)
    rows, window = [], None
    for either_side in (3, 7):
        lo, hi = (dep - timedelta(days=either_side)).isoformat(), (dep + timedelta(days=either_side)).isoformat()
        rows = _merge([doc for d, doc in docs.items() if lo <= d <= hi])
        window = either_side
        if len(rows) >= 7:
            break
    return verdict_from_rows(rows, window, current, departure, origin, destination)


def verdict_from_rows(rows, window, current, departure, orig, dest):
    """Copied from server.py `_verdict_from_rows` so the Mac and Firebase give the same answer."""
    values = [float(v) for _, v, _ in rows if v]
    if len(values) < 7:
        return {"status": "unavailable", "reason": "not_enough_history", "days": len(values)}
    cheaper_share = sum(1 for v in values if v > current) / len(values)
    position = 1 - cheaper_share
    recent = sum(values[-3:]) / 3
    earlier = values[-10:-3] if len(values) >= 10 else (values[:-3] or values)
    change = (recent - sum(earlier) / len(earlier)) / (sum(earlier) / len(earlier))
    trend = "climbing" if change > 0.03 else "easing" if change < -0.03 else "steady"
    if position < 0.33:
        zone, verdict_ = "good", "grab_it"
    elif position > 0.67:
        zone = "pricey"
        verdict_ = {"easing": "maybe_wait", "climbing": "dont_wait", "steady": "only_if_needed"}[trend]
    else:
        zone = "fair"
        verdict_ = {"climbing": "book_now", "easing": "worth_watching", "steady": "book_when_ready"}[trend]
    return {
        "status": "ok", "route": f"{orig}-{dest}", "departure": departure, "windowDays": window,
        "current": round(current), "low": round(min(values)), "high": round(max(values)),
        "average": round(sum(values) / len(values)), "days": len(values),
        "quotes": sum(n for *_, n in rows), "since": rows[0][0], "asOf": rows[-1][0],
        "cheaperThanShare": round(cheaper_share, 2), "position": round(position, 3),
        "trend": trend, "zone": zone, "verdict": verdict_,
        "series": [{"date": d, "price": round(v)} for d, v, _ in rows if v],
        "source": "google_history",
    }


# -- price-history chart (review screen): same reply shape as server.py's /api/route-price-history ----------------------
# A departure's history is "fresh" when its newest recorded day is at most this many days old (26 Nov 2026).
STALE_AFTER_DAYS = 2
# Google Flights shows departures up to about 11 months ahead; nothing to fetch beyond that or in the past.
REQUEST_MAX_LEAD_DAYS = 330


def needs_refresh(departure: str, last_recorded: Optional[str], departure_rows: int, today: date) -> bool:
    """True when the Mac should fetch Google's history for this departure: a valid future date whose own history is
    missing, thin (under 4 days) or more than STALE_AFTER_DAYS old."""
    if not DAY.match(departure or ""):
        return False
    try:
        dep = date.fromisoformat(departure)
    except ValueError:
        return False
    if not (today < dep <= today + timedelta(days=REQUEST_MAX_LEAD_DAYS)):
        return False
    if departure_rows < 4 or not last_recorded:
        return True
    return last_recorded < (today - timedelta(days=STALE_AFTER_DAYS)).isoformat()


def route_history(store, origin: str, destination: str, departure: str, carrier: str, current: str, today: date) -> Dict[str, Any]:
    origin, destination = (origin or "").strip().upper(), (destination or "").strip().upper()
    departure, carrier = (departure or "").strip(), re.sub(r"[^A-Z0-9]", "", (carrier or "").upper())[:3]
    days: List[Dict[str, Any]] = []
    refresh, last_recorded = False, None
    if CODE.match(origin) and CODE.match(destination) and origin != destination:
        rows: List[Tuple[str, float, int]] = []
        if DAY.match(departure):                           # 1. this departure date
            rows = _merge(list(store.departures(origin, destination, [departure]).values()))
        departure_rows = len(rows)
        last_departure_day = rows[-1][0] if rows else None
        refresh = needs_refresh(departure, last_departure_day, departure_rows, today)
        if len(rows) < 4:                                  # 2. the route across all departure dates
            route_rows = []
            for d, v in sorted((store.route(origin, destination).get("days") or {}).items()):
                if DAY.match(str(d)) and isinstance(v, (list, tuple)) and v and (p := _price(v[0])) is not None:
                    route_rows.append((d, p, int(v[1]) if len(v) > 1 and isinstance(v[1], (int, float)) else 1))
            if route_rows:
                rows = route_rows
        days = [{"date": d, "price": int(round(p)), "observation_count": n} for d, p, n in rows]
        last_recorded = days[-1]["date"] if days else None
    status = "none" if not days else ("stale" if refresh else "fresh")
    today_str = today.isoformat()
    c = _price(current) if str(current or "").strip() else None
    if c is not None:                                      # today's fare for the chosen flight
        c = int(c)
        for d in days:
            if d["date"] == today_str:
                d["price"] = c
                break
        else:
            days.append({"date": today_str, "price": c, "observation_count": 1})
    # history_status: "fresh", "stale" (gap or thin history for this date) or "none"; refresh: ask the Mac to fetch it.
    return {"status": "success", "route": f"{origin}-{destination}", "carrier": carrier, "departure_date": departure,
            "currency": "INR", "source": "google_history", "days": days,
            "history_status": status, "last_recorded": last_recorded, "refresh": refresh}


def request_refresh(db, origin: str, destination: str, departure: str, now) -> None:
    """Leave a note for the Mac (flight_ml_collector/refresh_requested_history.py) to fetch Google's history for this
    route and date. One document per route+date, so repeats only update the time and count. Server-side only."""
    from google.cloud.firestore_v1 import Increment
    db.collection("history_requests").document(history_id(origin, destination, departure)).set(
        {"origin": origin, "destination": destination, "departure": departure, "status": "pending",
         "requestedAt": now, "count": Increment(1)}, merge=True)
