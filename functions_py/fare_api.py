"""Request checks and reply shape shared by the Cloud Function (main.py) and the local server (server.py)."""
from __future__ import annotations

import re
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, Optional, Tuple

import fare_cache
import markup
import policy
import tripjack
from pax import Pax

IATA = re.compile(r"^[A-Za-z]{3}$")
IST = timezone(timedelta(hours=5, minutes=30))
FLIGHT_KEY = re.compile(r"^[A-Z0-9?]{2,3}\d{0,5}(\+[A-Z0-9?]{2,3}\d{0,5}){0,5}@\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")
ALTERNATIVES = 3
MAX_DAYS_AHEAD = 135   # how far ahead a flight can be bought (14 Nov 2026); keep equal to MAX_DAYS_AHEAD in js/flight_search_controls.js


def validate(args) -> Tuple[Optional[Dict[str, Any]], str]:
    o, d = (args.get("from") or "").strip(), (args.get("to") or "").strip()
    if not IATA.match(o) or not IATA.match(d) or o.upper() == d.upper():
        return None, "Please choose two different airports."
    try:
        day = date.fromisoformat((args.get("date") or "").strip())
    except ValueError:
        return None, "Please choose a valid date."
    today = datetime.now(IST).date()
    if day < today:
        return None, "Please choose a date from today onwards."
    if day > today + timedelta(days=MAX_DAYS_AHEAD):
        return None, f"Flights can be booked up to {MAX_DAYS_AHEAD} days ahead. Please choose an earlier date."
    try:
        adults = int(args.get("adults") or 1)
    except ValueError:
        adults = 0
    try:
        children, infants = int(args.get("children") or 0), int(args.get("infants") or 0)
    except ValueError:
        return None, "Children and infants must be numbers."
    pax = Pax(adults, children, infants)
    problem = pax.problem()
    if problem:
        return None, problem
    mode = (args.get("mode") or "list").lower()
    if mode not in ("list", "price", "review"):
        return None, "Unknown mode."
    q = {"origin": o.upper(), "destination": d.upper(), "date": day.isoformat(), "adults": adults, "children": children,
         "infants": infants, "pax": pax, "mode": mode}
    if mode == "review":
        key = (args.get("key") or "").strip()
        if not FLIGHT_KEY.match(key):
            return None, "Please choose a flight."
        try:
            fare = int(args.get("fare") or 0)
            kg = float(args.get("kg") or 0)
            price = float(args["price"]) if args.get("price") not in (None, "") else None
        except (TypeError, ValueError):
            return None, "Please choose a flight."
        q.update({"key": key, "fare": fare, "kg": max(0.0, kg), "price": price,
                  "fareName": (args.get("fareName") or "").strip()[:60] or None})
    return q, ""


def _with_pax(q: Dict[str, Any]) -> Dict[str, Any]:
    """q always carries q["pax"] (a Pax); callers that only set adults (and optionally children / infants) are fine."""
    if isinstance(q.get("pax"), Pax):
        return q
    return {**q, "pax": Pax(int(q.get("adults") or 1), int(q.get("children") or 0), int(q.get("infants") or 0))}


def run(store, q: Dict[str, Any], api_key: str, base_url: str, visitor_key: Optional[str],
        rules: Optional[list] = None, policies: Optional[list] = None) -> Tuple[int, Dict[str, Any]]:
    """Look up saved fares or run one TripJack search; return (HTTP status, JSON body).
    rules: the admin's markup rules (markup.clean_rules). Saved fares stay at TripJack's cost; customers see cost + markup.
    policies: the admin's fare-rule policies (policy.clean_rules), applied to the fare check's rules."""
    q = _with_pax(q)

    def fetch():
        reply = tripjack.search(api_key, q["origin"], q["destination"], q["date"], q["pax"], base_url=base_url)
        return tripjack.parse_offers(reply, q["pax"])

    if q["mode"] == "review":
        return run_review(store, q, api_key, base_url, visitor_key, rules=rules, policies=policies)
    price_mode = q["mode"] == "price"
    res = fare_cache.get_fares(
        store, q["origin"], q["destination"], q["date"], q["pax"], fetch,
        reason="date_tap" if price_mode else "list",
        max_age_s=fare_cache.PRICE_MAX_AGE_S if price_mode else fare_cache.LIST_MAX_AGE_S,
        visitor_key=visitor_key,
    )
    body: Dict[str, Any] = {"status": res.status, "source": "tripjack", "origin": q["origin"], "destination": q["destination"],
                            "date": q["date"], **q["pax"].counts()}
    if res.status != "ok":
        body["message"] = res.message
        return (429 if res.status == "limited" else 503), body
    flights = tripjack.public_view(markup.apply_to_flights(res.flights, rules or [], q["origin"], q["destination"], q["date"], q["pax"]))
    if price_mode:
        body["cheapest"] = flights[0]["fare"]["perAdult"] if flights else None
        body["flightCount"] = len(flights)
    else:
        body["flights"] = flights
    return 200, body



# ---------------------------------------------------------------------------
# review: the customer opened one flight. Re-check that exact fare with TripJack (latest price + rules).
# ---------------------------------------------------------------------------
def _fits(fare: Dict[str, Any], kg: float) -> bool:
    ck = ((fare.get("baggage") or {}).get("checkin") or {}).get("kg")
    return kg <= 0 or (ck is not None and ck >= kg)


def _match_fare(flight: Dict[str, Any], q: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    fares = flight.get("fares") or []
    for f in fares:   # the very fare the customer saw
        if f.get("index") == q["fare"] and f.get("fareName") == q["fareName"] and \
                (q["price"] is None or round(f.get("perAdult") or 0) == round(q["price"])):
            return f
    same_name = [f for f in fares if f.get("fareName") == q["fareName"] and _fits(f, q["kg"])]
    fitting = same_name or [f for f in fares if _fits(f, q["kg"])]
    return min(fitting, key=lambda f: f["total"]) if fitting else None


def _dep_minutes(iso: Optional[str]) -> Optional[int]:
    m = re.search(r"T(\d{2}):(\d{2})", iso or "")
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


def _alternatives(flights, q) -> list:
    """Closest other flights on the same day (by departure time) that have a fare with the chosen baggage."""
    target = _dep_minutes(q["key"].split("@", 1)[1])
    pool = [f for f in flights if f.get("key") != q["key"] and any(_fits(x, q["kg"]) for x in f.get("fares") or [])]
    pool.sort(key=lambda f: (abs((_dep_minutes(f.get("departure")) or 0) - (target or 0)), f["fare"]["total"]))
    return tripjack.public_view(pool[:ALTERNATIVES])


def _save_quote(store, q, cost: Dict[str, Any], shown: Dict[str, Any], now: float) -> Optional[str]:
    """Record what this check showed (TripJack cost, markup, price) under a random id the browser keeps with the booking.
    Never breaks the fare check: no id = the booking engine treats the booking's cost as unknown."""
    import secrets
    try:
        m = float(((shown.get("_markup") or {}).get("perTraveller")) or 0)
        pax = Pax.of(q.get("pax") or q.get("adults") or 1)
        travellers = int(((shown.get("_markup") or {}).get("travellers")) or pax.seats)
        quote = {"key": q["key"], "origin": q["origin"], "destination": q["destination"], "date": q["date"], "adults": pax.adults,
                 "children": pax.children, "infants": pax.infants, "party": pax.total,
                 "fareName": shown.get("fareName"), "costPerAdult": cost.get("perAdult"), "costTotal": cost.get("total"),
                 "costPerChild": cost.get("perChild"), "costPerInfant": cost.get("perInfant"),
                 "pricePerChild": shown.get("perChild"), "pricePerInfant": shown.get("perInfant"),
                 "markupPerTraveller": m, "markupTotal": round(m * travellers, 2),
                 "pricePerAdult": shown.get("perAdult"), "priceTotal": shown.get("total"), "createdAt": now}
        if quote["costTotal"] is None or quote["priceTotal"] is None:
            return None
        quote_id = secrets.token_urlsafe(16)
        store.save_quote(quote_id, quote)
        return quote_id
    except Exception:
        return None


def run_review(store, q, api_key, base_url, visitor_key, clock=time.time, rules=None, policies=None):
    q = _with_pax(q)
    base_body = {"source": "tripjack", "origin": q["origin"], "destination": q["destination"], "date": q["date"],
                 **q["pax"].counts(), "key": q["key"]}
    day = datetime.fromtimestamp(clock(), timezone.utc).strftime("%Y-%m-%d")

    def saved_flights():
        doc = store.get(fare_cache.cache_id(q["origin"], q["destination"], q["date"], q["pax"]))
        return (doc or {}).get("flights") or [] if (doc or {}).get("status") == "ready" else []

    def priced(flights):   # customer prices (cost + markup), so the fare the customer saw can be matched exactly
        return markup.apply_to_flights(flights, rules or [], q["origin"], q["destination"], q["date"], q["pax"], now=clock())

    def find(flights):
        flight = next((f for f in flights if f.get("key") == q["key"]), None)
        return flight, (_match_fare(flight, q) if flight else None)

    def reviewed(fare):
        rid = fare_cache.review_id(q["origin"], q["destination"], q["date"], q["pax"], q["key"], fare.get("fareName"),
                                   ((fare.get("baggage") or {}).get("checkin") or {}).get("text"))
        saved = store.get_review(rid)
        if saved and clock() - float(saved.get("checkedAt") or 0) <= fare_cache.REVIEW_MAX_AGE_S:
            return saved["review"], saved["checkedAt"]
        if not fare.get("_priceId"):
            return None, None
        store.count_review(day)
        try:
            data = tripjack.parse_review(tripjack.review(api_key, fare["_priceId"], base_url=base_url), q["pax"])
        except Exception:
            return None, None
        if data.get("key") and data["key"] != q["key"]:
            return None, None
        now = clock()
        store.save_review(rid, {"review": data, "checkedAt": now})
        return data, now

    def answer(data, checked_at, flight):
        cost = dict(data.get("fare") or {})          # TripJack's price, before markup
        data = markup.apply_to_review(data, rules or [], q["origin"], q["destination"], q["date"], (flight or {}).get("airlineCode"),
                                      int((flight or {}).get("stops") or 0), q["pax"], now=clock())
        data = policy.apply_to_review(data, policies or [], q["origin"], q["destination"], q["date"], q["key"],
                                      (flight or {}).get("airlineCode"))
        body = {**base_body, "status": "ok", "review": tripjack.public_view(data), "checkedAt": checked_at}
        new = (data.get("fare") or {}).get("perAdult")
        if q["price"] is not None and new is not None and round(new) != round(q["price"]):
            body.update({"priceChanged": True, "previousPrice": round(q["price"]), "price": round(new)})
        else:
            body.update({"priceChanged": False, "price": round(new) if new is not None else None})
        body["quoteId"] = _save_quote(store, q, cost, data.get("fare") or {}, clock())
        return 200, body

    # 1. the saved fare (from the results list everyone shares)
    flight, fare = find(priced(saved_flights()))
    if fare:
        data, at = reviewed(fare)
        if data:
            return answer(data, at, flight)

    # 2. its price ID has expired or it isn't saved: one fresh search, then try again
    def fetch():
        reply = tripjack.search(api_key, q["origin"], q["destination"], q["date"], q["pax"], base_url=base_url)
        return tripjack.parse_offers(reply, q["pax"])

    res = fare_cache.get_fares(store, q["origin"], q["destination"], q["date"], q["pax"], fetch,
                               reason="review_refresh", max_age_s=0, visitor_key=visitor_key, clock=clock)
    if res.status != "ok" or res.message == "stale":
        return (429 if res.status == "limited" else 503), {**base_body, "status": "error" if res.status == "ok" else res.status,
                                                          "message": res.message if res.status != "ok" else "We couldn't confirm this fare right now."}
    fresh = priced(res.flights)
    flight, fare = find(fresh)
    if not fare:
        return 200, {**base_body, "status": "gone", "alternatives": _alternatives(fresh, q),
                     "message": "This flight is no longer available with the baggage you chose."}
    data, at = reviewed(fare)
    if not data:
        return 503, {**base_body, "status": "error", "message": "We couldn't confirm this fare right now."}
    return answer(data, at, flight)
