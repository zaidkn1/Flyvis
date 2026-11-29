"""Markup rules (Zaid, 7 Nov 2026): Flyvo's margin added to TripJack fares before customers see them.

Rules live in Firestore system_settings/markup {rules: [...]} (admins only; edited on the admin Markup page) and are
applied by the fare service to every price it returns (results, date-row prices, the fare check). The booking engine
keeps working with TripJack's real cost, so customer paid - TripJack cost = Flyvo's margin.

A rule (every condition is optional; empty = any):
  name, active (bool), priority (higher wins)
  origin, destination (IATA), bothWays (also the return direction)
  market: any | domestic | international | india_gulf | gulf_gulf
  airlines: ["6E", "IX", ...] (the flight's main airline)
  stops: any | nonstop | connecting
  travelFrom, travelTo: departure dates (YYYY-MM-DD, inclusive)
  saleFrom, saleTo: dates the customer is searching / booking (inclusive)
  leadMin, leadMax: days before departure
  weekdays: departure days [0=Mon .. 6=Sun]
  fareMin, fareMax: only when TripJack's fare per traveller is in this range
  type: fixed | percent, value (₹ or %), minAmount, maxAmount (caps on a percent markup, ₹)
Applied per traveller. When several rules match: the highest priority wins; on a tie, the rule with more conditions
(more specific); then the most recently changed. No match = no markup.
"""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from pax import Pax

IST = timezone(timedelta(hours=5, minutes=30))
MARKETS = ("any", "domestic", "international", "india_gulf", "gulf_gulf")
STOPS = ("any", "nonstop", "connecting")
MAX_PERCENT = 50.0
MAX_FIXED = 50000.0
GULF = {"DXB", "SHJ", "AUH", "DOH", "MCT", "BAH", "KWI", "RUH", "JED", "DMM", "RKT", "SLL", "MED", "TIF", "AAN", "DWC"}
INDIA = {"COK", "CCJ", "TRV", "CNN", "IXE", "DEL", "BOM", "HYD", "MAA", "BLR", "TRZ", "LKO", "AMD", "CCU", "GOI", "GOX", "JAI",
         "PNQ", "IXC", "PAT", "GAU", "BBI", "VNS", "IXB", "IXR", "IDR", "SXR", "IXM", "VTZ", "NAG", "IXJ", "ATQ", "BDQ", "STV",
         "CJB", "IXZ", "RPR", "BHO", "UDR", "DED", "IXA", "VGA", "TIR", "HBX", "MYQ", "IXG"}


def _code(v: Any) -> str:
    return str(v or "").strip().upper()


def _day(v: Any) -> Optional[str]:
    try:
        return date.fromisoformat(str(v)[:10]).isoformat() if v else None
    except ValueError:
        return None


def _num(v: Any) -> Optional[float]:
    try:
        f = float(v)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def normalize(rule: Dict[str, Any]) -> Dict[str, Any]:
    """Clean one rule; raises ValueError with a plain message if it can't be used."""
    r = dict(rule or {})
    out = {"id": str(r.get("id") or ""), "name": str(r.get("name") or "").strip()[:80] or "Markup rule",
           "active": r.get("active", True) is not False, "priority": int(_num(r.get("priority")) or 0)}
    for k in ("origin", "destination"):
        c = _code(r.get(k))
        if c and (len(c) != 3 or not c.isalpha()):
            raise ValueError(f"{k.title()} must be a 3-letter airport code")
        out[k] = c
    out["bothWays"] = bool(r.get("bothWays"))
    out["market"] = r.get("market") if r.get("market") in MARKETS else "any"
    out["airlines"] = sorted({_code(a) for a in (r.get("airlines") or []) if 2 <= len(_code(a)) <= 3})
    out["stops"] = r.get("stops") if r.get("stops") in STOPS else "any"
    for k in ("travelFrom", "travelTo", "saleFrom", "saleTo"):
        out[k] = _day(r.get(k))
    for a, b, what in (("travelFrom", "travelTo", "Travel dates"), ("saleFrom", "saleTo", "Booking dates")):
        if out[a] and out[b] and out[a] > out[b]:
            raise ValueError(f"{what}: the start is after the end")
    for k in ("leadMin", "leadMax", "fareMin", "fareMax", "minAmount", "maxAmount"):
        v = _num(r.get(k))
        out[k] = None if v is None or v < 0 else v
    for a, b, what in (("leadMin", "leadMax", "Days before departure"), ("fareMin", "fareMax", "Fare range"), ("minAmount", "maxAmount", "Markup limits")):
        if out[a] is not None and out[b] is not None and out[a] > out[b]:
            raise ValueError(f"{what}: the minimum is above the maximum")
    out["weekdays"] = sorted({int(d) for d in (r.get("weekdays") or []) if str(d).isdigit() and 0 <= int(d) <= 6})
    t = r.get("type") if r.get("type") in ("fixed", "percent") else None
    v = _num(r.get("value"))
    if not t or v is None or v < 0:
        raise ValueError("Choose fixed or percent and enter an amount of 0 or more")
    if t == "percent" and v > MAX_PERCENT:
        raise ValueError(f"A percent markup can be at most {MAX_PERCENT:.0f}%")
    if t == "fixed" and v > MAX_FIXED:
        raise ValueError(f"A fixed markup can be at most ₹{MAX_FIXED:,.0f}")
    out["type"], out["value"] = t, v
    out["updatedAt"] = r.get("updatedAt") or ""
    return out


def clean_rules(rules: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Usable, active rules only (a broken rule is skipped, never applied half-way)."""
    good = []
    for r in rules or []:
        try:
            n = normalize(r)
        except (ValueError, TypeError):
            continue
        if n["active"]:
            good.append(n)
    return good


def market_of(origin: str, destination: str) -> List[str]:
    a, b = _code(origin), _code(destination)
    out = ["any"]
    if a in INDIA and b in INDIA:
        out.append("domestic")
    else:
        out.append("international")
    if (a in INDIA and b in GULF) or (a in GULF and b in INDIA):
        out.append("india_gulf")
    if a in GULF and b in GULF:
        out.append("gulf_gulf")
    return out


def specificity(r: Dict[str, Any]) -> int:
    keys = ("origin", "destination", "travelFrom", "travelTo", "saleFrom", "saleTo", "leadMin", "leadMax", "fareMin", "fareMax")
    return (sum(1 for k in keys if r.get(k) not in (None, "")) + (1 if r.get("airlines") else 0) + (1 if r.get("weekdays") else 0)
            + (1 if r.get("market") not in (None, "any") else 0) + (1 if r.get("stops") not in (None, "any") else 0))


def matches(r: Dict[str, Any], ctx: Dict[str, Any]) -> bool:
    o, d = _code(ctx["origin"]), _code(ctx["destination"])
    pairs = [(o, d)] + ([(d, o)] if r.get("bothWays") else [])
    if not any((not r["origin"] or r["origin"] == a) and (not r["destination"] or r["destination"] == b) for a, b in pairs):
        return False
    if r["market"] not in market_of(o, d):
        return False
    if r["airlines"] and _code(ctx.get("airline")) not in r["airlines"]:
        return False
    stops = int(ctx.get("stops") or 0)
    if (r["stops"] == "nonstop" and stops != 0) or (r["stops"] == "connecting" and stops == 0):
        return False
    dep, today = ctx["date"], ctx["today"]
    if (r["travelFrom"] and dep < r["travelFrom"]) or (r["travelTo"] and dep > r["travelTo"]):
        return False
    if (r["saleFrom"] and today < r["saleFrom"]) or (r["saleTo"] and today > r["saleTo"]):
        return False
    lead = (date.fromisoformat(dep) - date.fromisoformat(today)).days
    if (r["leadMin"] is not None and lead < r["leadMin"]) or (r["leadMax"] is not None and lead > r["leadMax"]):
        return False
    if r["weekdays"] and date.fromisoformat(dep).weekday() not in r["weekdays"]:
        return False
    fare = ctx.get("fare")
    if fare is not None and ((r["fareMin"] is not None and fare < r["fareMin"]) or (r["fareMax"] is not None and fare > r["fareMax"])):
        return False
    return True


def pick(rules: List[Dict[str, Any]], ctx: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    hits = [r for r in rules if matches(r, ctx)]
    if not hits:
        return None
    return max(hits, key=lambda r: (r["priority"], specificity(r), str(r.get("updatedAt") or "")))


def amount(r: Optional[Dict[str, Any]], fare: float) -> float:
    """₹ per traveller, rounded to the rupee."""
    if not r:
        return 0.0
    m = r["value"] if r["type"] == "fixed" else fare * r["value"] / 100.0
    if r["type"] == "percent":
        if r["minAmount"] is not None:
            m = max(m, r["minAmount"])
        if r["maxAmount"] is not None:
            m = min(m, r["maxAmount"])
    return float(round(max(0.0, m)))


def today_ist(now: Optional[float] = None) -> str:
    return datetime.fromtimestamp(now if now is not None else datetime.now(timezone.utc).timestamp(), IST).date().isoformat()


MARKUP_ON_INFANTS = False    # the markup is per traveller with a seat (adults + children); infants carry none (29 Nov 2026)


def _priced(fare: Dict[str, Any], add: float, adults: Any, rule: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    pax = Pax.of(adults)
    travellers = pax.total if MARKUP_ON_INFANTS else pax.seats
    f = dict(fare)
    if add:
        # base + taxes would no longer add up to the price shown, so they stay server-side
        for k in ("base", "taxes"):
            if k in f:
                f["_" + k] = f.pop(k)
        if isinstance(f.get("perAdult"), (int, float)):
            f["perAdult"] = round(f["perAdult"] + add, 2)
        if isinstance(f.get("perChild"), (int, float)):
            f["perChild"] = round(f["perChild"] + add, 2)
        if isinstance(f.get("perInfant"), (int, float)) and MARKUP_ON_INFANTS:
            f["perInfant"] = round(f["perInfant"] + add, 2)
        if isinstance(f.get("total"), (int, float)):
            f["total"] = round(f["total"] + add * max(1, travellers), 2)
    f["_markup"] = ({"perTraveller": add, "travellers": travellers, "rule": (rule or {}).get("id") or (rule or {}).get("name")}
                    if rule else None)
    return f


def apply_to_flights(flights: List[Dict[str, Any]], rules: List[Dict[str, Any]], origin: str, destination: str, travel_date: str,
                     adults: Any = 1, now: Optional[float] = None) -> List[Dict[str, Any]]:
    """Customer prices: each fare + its markup. Cheapest-first order and the top-level fare are recomputed."""
    if not rules:
        return flights
    today = today_ist(now)
    out = []
    for fl in flights or []:
        fl = dict(fl)
        fares = []
        for x in fl.get("fares") or []:
            ctx = {"origin": origin, "destination": destination, "date": travel_date, "today": today,
                   "airline": fl.get("airlineCode"), "stops": fl.get("stops"), "fare": x.get("perAdult")}
            rule = pick(rules, ctx)
            fares.append(_priced(x, amount(rule, float(x.get("perAdult") or 0)), adults, rule))
        if fares:
            fares.sort(key=lambda x: x.get("total") or 0)
            fl["fares"] = fares
            c = fares[0]
            top = {k: v for k, v in (fl.get("fare") or {}).items() if k not in ("base", "taxes")}
            top.update({k: c[k] for k in ("total", "perAdult", "perChild", "perInfant", "party", "fareName", "refundable", "currency") if k in c})
            fl["fare"] = top
        out.append(fl)
    return sorted(out, key=lambda f: ((f.get("fare") or {}).get("total") or 0, f.get("departure") or ""))


def apply_to_review(review: Dict[str, Any], rules: List[Dict[str, Any]], origin: str, destination: str, travel_date: str,
                    airline: Optional[str], stops: int, adults: Any = 1, now: Optional[float] = None) -> Dict[str, Any]:
    if not rules:
        return review
    fare = dict(review.get("fare") or {})
    ctx = {"origin": origin, "destination": destination, "date": travel_date, "today": today_ist(now), "airline": airline,
           "stops": stops, "fare": fare.get("perAdult")}
    rule = pick(rules, ctx)
    priced = _priced(fare, amount(rule, float(fare.get("perAdult") or 0)), adults, rule)
    return {**review, "fare": priced}
