#!/usr/bin/env python3
"""
Weekly check: is the book-or-wait model worth showing, and where do fare locks make money?

Read-only. Run from the project folder:
    python3 flight_ml_collector/challengers/weekly_check.py              # predictions since 2026-11-03
    python3 flight_ml_collector/challengers/weekly_check.py --since 2026-10-24

Part 1 compares, on real 24-hour outcomes logged by the collector:
  - the model (Challenger B, WAIT when its internal estimate passes the threshold)
  - the simple rule (WAIT when today's fare is >10% above this date's recent average)
  - random picks with the same number of waits
"Saved by waiting" = today's cheapest fare minus the cheapest fare ~24h later (+ is good).
Show the model to customers only if it beats the rule, on several routes, for several weeks.

Part 2 replays the website's fare lock on recorded fares: the customer locks today's fare,
Flyvis books the first fare below it, otherwise at T-11 days; profit = locked - booked.
Locks need 14+ days (domestic) or 25+ days (international) before departure.
"""
import argparse
import json
import sqlite3
from pathlib import Path

import numpy as np
import pandas as pd

DB = Path(__file__).resolve().parent.parent / "live_quotes.sqlite"
INDIA = {"DEL", "BOM", "BLR", "HYD", "CCU", "GOI", "COK", "MAA", "CCJ", "TRV", "AMD", "PNQ", "JAI"}


def part1(db, since):
    c = pd.read_sql_query("""
        SELECT route, departure_date, decision_time, current_price, outcome_price_24h, action, features_json
        FROM challenger_predictions
        WHERE model_name='challenger_b' AND is_backfilled=0 AND outcome_status='VERIFIED' AND decision_time >= ?""",
        db, params=(since,))
    print(f"\n=== 1. Book-or-wait signal: {len(c)} predictions with a 24h outcome since {since} ===")
    if len(c) < 50:
        print("Too few outcomes yet; check again next week.")
        return
    c["saved"] = c.current_price - c.outcome_price_24h
    f = c.features_json.apply(json.loads)
    c["ratio"] = f.apply(lambda d: d.get("ratio_to_hist_mean"))
    c["lead"] = f.apply(lambda d: d.get("calendar_lead_days") or 0)
    print(f"Fares fell {(c.saved > 0).mean():.0%}, rose {(c.saved < 0).mean():.0%} of the time; "
          f"routes {c.route.nunique()}, departure dates {c.departure_date.nunique()}")

    def line(mask, name):
        s = c.loc[mask, "saved"]
        print(f"  {name:44s} waits {int(mask.sum()):5d} | saved ₹{s.sum():>11,.0f} | per wait ₹{(s.mean() if len(s) else 0):>7,.0f}"
              f" | fell after wait {((s > 0).mean() if len(s) else 0):.0%}")
        return s.sum()

    m = line(c.action == "WAIT", "Model")
    rule = (pd.to_numeric(c.ratio, errors="coerce") > 1.10) & (c.lead > 7)
    r = line(rule, "Rule: >10% above this date's recent average")
    rng = np.random.default_rng(0)
    rate = (c.action == "WAIT").mean()
    rand = [c.loc[rng.random(len(c)) < rate, "saved"].sum() for _ in range(1000)]
    print(f"  {'Random, same number of waits (median)':44s} saved ₹{np.median(rand):>11,.0f}")
    print(f"  No signal (no history yet): {(c.action == 'NO_SIGNAL').mean():.0%} of predictions")
    by = pd.DataFrame({"model": c[c.action == "WAIT"].groupby("route").saved.sum(),
                       "rule": c[rule].groupby("route").saved.sum()}).fillna(0)
    print(f"  Routes where the model beat the rule: {(by.model > by.rule).sum()} of {len(by)}")
    print("  VERDICT:", "model ahead of the rule" if m > r else "keep the rule; model not ahead yet")


def part2(db, since):
    df = pd.read_sql_query("""
        SELECT origin AS o, destination AS d, departure_date AS dep, observed_at AS t, min_price AS p
        FROM fare_searches WHERE source = 'fixed-dates-12h' AND observed_at >= ?""", db, params=(since,))
    if df.empty:
        print("\n=== 2. Fare lock replay: no collector data yet ===")
        return
    df["t"] = pd.to_datetime(df.t, utc=True, format="ISO8601")
    df["dep"] = pd.to_datetime(df.dep).dt.tz_localize("UTC")
    df = df.groupby(["o", "d", "dep", df.t.dt.floor("6h")]).p.min().reset_index()
    end, rows = df.t.max(), []
    for (o, d, dep), g in df.groupby(["o", "d", "dep"]):
        g = g.sort_values("t")
        stop = dep - pd.Timedelta(days=11)
        if stop > end:
            continue
        upto = g[g.t <= stop]
        if upto.empty:
            continue
        p_stop = upto.iloc[-1].p
        minlead = 14 if (o in INDIA and d in INDIA) else 25
        for _, r in upto[(dep - upto.t).dt.days >= minlead].iterrows():
            fut = upto[upto.t > r.t]
            if fut.empty:
                continue
            lower = fut[fut.p < r.p]
            rows.append({"route": f"{o}-{d}", "dep": dep.date(), "profit": r.p - (lower.iloc[0].p if len(lower) else p_stop)})
    R = pd.DataFrame(rows)
    print(f"\n=== 2. Fare lock replay: {len(R)} simulated locks, departures {sorted(set(R.dep)) if len(R) else []} ===")
    if R.empty:
        return
    print(f"  Total ₹{R.profit.sum():,.0f} | per lock ₹{R.profit.mean():,.0f} | loss-making {(R.profit < 0).mean():.0%} | worst ₹{R.profit.min():,.0f}")
    g = R.groupby("route").profit.agg(locks="count", total="sum", per_lock="mean", worst="min",
                                      loss_share=lambda s: (s < 0).mean()).sort_values("per_lock")
    print(g.round(2).to_string())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--since", default="2026-11-03", help="first decision date to include (YYYY-MM-DD)")
    ap.add_argument("--db", default=str(DB))
    a = ap.parse_args()
    db = sqlite3.connect(f"file:{a.db}?mode=ro", uri=True, timeout=30)
    part1(db, a.since)
    summ = Path(a.db).with_name("fare_summary.sqlite")
    if summ.exists():
        part2(sqlite3.connect(f"file:{summ}?mode=ro", uri=True, timeout=30), a.since)


if __name__ == "__main__":
    main()
