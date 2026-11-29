"""Flyvo fare-rule policies (Zaid, 7 Nov 2026): add to, replace or hide TripJack's fare rules for a route / dates / flight.

Rules live in Firestore system_settings/fare_policies {rules: [...]} (admins only; edited on the admin "Fare rules" page)
and are applied to the fare check's rules ("Good to know before you pay"). TripJack's own rules are kept server-side
(_airlineRules / _airlineNotes): they are what TripJack charges Flyvo, whatever the customer is shown.

A rule (every condition is optional; empty = any):
  name, active (bool), priority (higher wins), note
  origin, destination (IATA), bothWays
  flightNumbers: ["IX435", "6E1403"]  (matches if the itinerary contains any of them; spaces ignored)
  airlines: ["IX", ...]               (the first flight's airline)
  travelFrom, travelTo: departure dates (YYYY-MM-DD, inclusive; the same date twice = one day)
  sections: {CANCELLATION|DATECHANGE|NO_SHOW|SEAT_CHARGEABLE: {mode, items: [{when, text}]}}
  notes: {mode, items: ["text", ...]}
  mode: keep (TripJack's only) | add (TripJack's + ours) | replace (ours only) | hide (nothing)
One rule applies per fare: highest priority, then the most conditions, then the most recently changed.
"""
from __future__ import annotations

import re
from datetime import date
from typing import Any, Dict, List, Optional

KINDS = ["CANCELLATION", "DATECHANGE", "NO_SHOW", "SEAT_CHARGEABLE"]
TITLES = {"CANCELLATION": "Cancellation", "DATECHANGE": "Date change", "NO_SHOW": "If you miss the flight", "SEAT_CHARGEABLE": "Seats"}
MODES = ("keep", "add", "replace", "hide")
MAX_ITEMS, MAX_TEXT = 12, 400
FLIGHT_NO = re.compile(r"^(?=[A-Z0-9]{0,1}[A-Z])[A-Z0-9]{2}\d{1,5}$")   # airline code (one letter at least) + number


def _code(v: Any) -> str:
    return str(v or "").strip().upper()


def _day(v: Any) -> Optional[str]:
    try:
        return date.fromisoformat(str(v)[:10]).isoformat() if v else None
    except ValueError:
        return None


def _text(v: Any, n: int = MAX_TEXT) -> str:
    return re.sub(r"\s+", " ", str(v or "")).strip()[:n]


def flight_no(v: Any) -> str:
    return re.sub(r"[\s\-]", "", _code(v))


def normalize(rule: Dict[str, Any]) -> Dict[str, Any]:
    """Clean one rule; raises ValueError with a plain message if it can't be used."""
    r = dict(rule or {})
    try:
        priority = int(float(r.get("priority") or 0))
    except (TypeError, ValueError):
        priority = 0
    out: Dict[str, Any] = {"id": str(r.get("id") or ""), "name": _text(r.get("name"), 80) or "Fare rule",
                           "active": r.get("active", True) is not False, "priority": priority}
    for k in ("origin", "destination"):
        c = _code(r.get(k))
        if c and (len(c) != 3 or not c.isalpha()):
            raise ValueError(f"{k.title()} must be a 3-letter airport code")
        out[k] = c
    out["bothWays"] = bool(r.get("bothWays"))
    nums = sorted({flight_no(x) for x in (r.get("flightNumbers") or []) if flight_no(x)})
    bad = [x for x in nums if not FLIGHT_NO.match(x)]
    if bad:
        raise ValueError(f"Flight number {bad[0]} doesn't look right (e.g. IX 435)")
    out["flightNumbers"] = nums
    out["airlines"] = sorted({_code(a) for a in (r.get("airlines") or []) if 2 <= len(_code(a)) <= 3})
    out["travelFrom"], out["travelTo"] = _day(r.get("travelFrom")), _day(r.get("travelTo"))
    if out["travelFrom"] and out["travelTo"] and out["travelFrom"] > out["travelTo"]:
        raise ValueError("Travel dates: the start is after the end")
    sections = {}
    for kind in KINDS:
        s = (r.get("sections") or {}).get(kind) or {}
        mode = s.get("mode") if s.get("mode") in MODES else "keep"
        items = []
        for it in (s.get("items") or [])[:MAX_ITEMS]:
            it = it if isinstance(it, dict) else {"text": it}
            t = _text(it.get("text"))
            if t:
                items.append({"when": _text(it.get("when"), 80) or None, "text": t})
        if mode in ("add", "replace") and not items:
            raise ValueError(f"{TITLES[kind]}: write Flyvo's rule, or choose keep / hide")
        sections[kind] = {"mode": mode, "items": items if mode in ("add", "replace") else []}
    n = r.get("notes") or {}
    nmode = n.get("mode") if n.get("mode") in MODES else "keep"
    nitems = [t for t in (_text(x) for x in (n.get("items") or [])[:MAX_ITEMS]) if t]
    if nmode in ("add", "replace") and not nitems:
        raise ValueError("Other notes: write Flyvo's note, or choose keep / hide")
    out["sections"] = sections
    out["notes"] = {"mode": nmode, "items": nitems if nmode in ("add", "replace") else []}
    if all(s["mode"] == "keep" for s in sections.values()) and nmode == "keep":
        raise ValueError("This rule changes nothing: choose add, replace or hide for at least one section")
    out["updatedAt"] = r.get("updatedAt") or ""
    return out


def clean_rules(rules: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    good = []
    for r in rules or []:
        try:
            n = normalize(r)
        except (ValueError, TypeError, AttributeError):
            continue
        if n["active"]:
            good.append(n)
    return good


def specificity(r: Dict[str, Any]) -> int:
    return (sum(1 for k in ("origin", "destination", "travelFrom", "travelTo") if r.get(k))
            + (2 if r.get("flightNumbers") else 0) + (1 if r.get("airlines") else 0))


def flights_of(key: str) -> List[str]:
    """'IX435+IX436@2026-12-06T05:55' -> ['IX435', 'IX436']"""
    return [flight_no(x) for x in str(key or "").split("@", 1)[0].split("+") if x]


def matches(r: Dict[str, Any], ctx: Dict[str, Any]) -> bool:
    o, d = _code(ctx["origin"]), _code(ctx["destination"])
    pairs = [(o, d)] + ([(d, o)] if r.get("bothWays") else [])
    if not any((not r["origin"] or r["origin"] == a) and (not r["destination"] or r["destination"] == b) for a, b in pairs):
        return False
    if r["flightNumbers"] and not set(r["flightNumbers"]) & set(ctx.get("flights") or []):
        return False
    if r["airlines"] and _code(ctx.get("airline")) not in r["airlines"]:
        return False
    dep = ctx["date"]
    if (r["travelFrom"] and dep < r["travelFrom"]) or (r["travelTo"] and dep > r["travelTo"]):
        return False
    return True


def pick(rules: List[Dict[str, Any]], ctx: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    hits = [r for r in rules if matches(r, ctx)]
    return max(hits, key=lambda r: (r["priority"], specificity(r), str(r.get("updatedAt") or ""))) if hits else None


def apply_to_review(review: Dict[str, Any], rules: List[Dict[str, Any]], origin: str, destination: str, travel_date: str,
                    key: str, airline: Optional[str]) -> Dict[str, Any]:
    """The rules the customer sees. Each shown item carries by: 'airline' | 'flyvo'."""
    if not rules:
        return review
    ctx = {"origin": origin, "destination": destination, "date": travel_date, "flights": flights_of(key), "airline": airline}
    rule = pick(rules, ctx)
    if not rule:
        return review
    airline_rules = {x.get("kind"): x for x in (review.get("rules") or [])}
    out_rules = []
    for kind in KINDS + [k for k in airline_rules if k not in KINDS]:
        theirs = [dict(i, by="airline") for i in (airline_rules.get(kind) or {}).get("items") or []]
        s = rule["sections"].get(kind) or {"mode": "keep", "items": []}
        ours = [dict(i, by="flyvo") for i in s["items"]]
        items = {"keep": theirs, "add": theirs + ours, "replace": ours, "hide": []}[s["mode"]]
        if items:
            out_rules.append({"kind": kind, "title": (airline_rules.get(kind) or {}).get("title") or TITLES.get(kind, kind.title()),
                              "items": items})
    nm = rule["notes"]["mode"]
    theirs_n = list(review.get("notes") or [])
    notes = {"keep": theirs_n, "add": theirs_n + rule["notes"]["items"], "replace": list(rule["notes"]["items"]), "hide": []}[nm]
    shown = [i for x in out_rules for i in x["items"]]
    flyvo_only = bool(shown) and all(i["by"] == "flyvo" for i in shown)
    return {**review, "rules": out_rules, "notes": notes,
            "smallPrint": [] if flyvo_only else review.get("smallPrint") or [],
            "rulesBy": "flyvo" if flyvo_only else ("mixed" if any(i["by"] == "flyvo" for i in shown) else "airline"),
            "_airlineRules": review.get("rules") or [], "_airlineNotes": review.get("notes") or [],
            "_policyRule": rule.get("id") or rule.get("name")}
