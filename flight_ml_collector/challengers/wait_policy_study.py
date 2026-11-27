#!/usr/bin/env python3
"""
Wait-or-book study (Challenger C), built for the booking engine's question:
  "A customer pays today's fare L days before departure (L = 15-60). If Flyvo waits instead of booking at once,
   booking at the latest 14 days before departure, does Flyvo end up paying less or more?"

Data: Google's ~60-day daily price history per route + departure date (fare_summary.sqlite, google_insights;
filled by run_backfill.command and the fixed-dates collector). The price is the route's cheapest fare that day,
not one specific flight, so results are an estimate for the engine (which books the customer's exact flight).

Policies compared on every (route, departure, payment day):
  book at once | always wait to day 14 | wait for a drop (+/- stop) | rule: wait only if >10% above the 2-week
  average | model: wait if the predicted gain is above a hurdle (trained and judged on routes it has not seen).
Margin = fare the customer paid - fare Flyvo books at (+ = Flyvo pays less; - = Flyvo covers the rise).

Run from the visa folder (read-only on the database; writes the model to challengers/artifacts/):
    python3 flight_ml_collector/challengers/wait_policy_study.py
    python3 flight_ml_collector/challengers/wait_policy_study.py --csv scratch/price_histories.csv.gz
Re-run monthly: more departure dates (December, Christmas) become complete as time passes.
Also reported (10 Nov 2026): the model with trend inputs, and the "no second wait" safety rule.
Bad prices (11 Nov 2026) are cleaned with functions_py/wait_model.clean_lows, the booking engine's own code.
"""
import argparse
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
DB = ROOT.parent / "fare_summary.sqlite"
ARTIFACTS = ROOT / "artifacts"
BOOK_BY = 14
DROP, STOP = 0.03, 0.05          # waiting policy: book on a 3% drop, or a 5% rise, else at day 14
HURDLE = 0.02                    # model waits only if it predicts a gain above 2% of the fare
GULF = {"DXB", "SHJ", "AUH", "DOH", "MCT", "BAH", "KWI", "RUH", "JED", "DMM"}
INDIA = {"COK", "CCJ", "TRV", "CNN", "IXE", "DEL", "BOM", "HYD", "MAA", "BLR", "TRZ", "LKO", "AMD", "CCU", "GOI", "JAI", "PNQ"}
FEATURES_V1 = ["L", "r_mean", "r_min", "r_max", "r_7", "vol", "logp", "dow", "grp"]
# Trend inputs (Zaid, 10 Nov 2026, after 20 Nov New York-Delhi): tell a short spike, which tends to fall back, from a fare
# that has been climbing for weeks into a busy period, which keeps rising.
#   r_30: price now / price 30 days earlier   r_min30: price now / lowest of the last 30 days
#   up21: share of the last 21 days on which the price went up
FEATURES = FEATURES_V1 + ["r_30", "r_min30", "up21"]
# 10 Nov 2026 test (71,630 cases, departures 5-20 Nov): the trend inputs did NOT help (₹172 vs ₹177 per customer;
# 20 Nov -₹2,287 vs -₹1,862), so the saved model keeps the original inputs. Re-check at every re-run.
# 11 Nov 2026, after removing bad prices (70,435 cases): trend inputs ₹148-167 vs ₹133-140 per customer over 3 route
# splits, but worse on 20 Nov (-₹1,855 vs -₹1,408, 3 routes). Still the original inputs; decide at the mid-December run.
SAVE_FEATURES = FEATURES_V1
BLOCK_DAYS = 7      # no second wait: after a wait on a route + departure hits the +5% stop, don't wait there for 7 days


def load(csv=None):
    if csv:
        df = pd.read_csv(csv)
    else:
        rows = []
        con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
        for src, o, d, dep, obs, h in con.execute(
                "SELECT source, origin, destination, departure_date, observed_at, history_json FROM google_insights WHERE history_json IS NOT NULL"):
            try:
                hist = json.loads(h)
            except ValueError:
                continue
            rows += [(src, o, d, dep, obs[:19], p[0], p[1]) for p in hist
                     if isinstance(p, (list, tuple)) and len(p) >= 2 and isinstance(p[1], (int, float))]
        df = pd.DataFrame(rows, columns=["source", "origin", "destination", "departure_date", "observed_at", "day", "price"])
    df["day"] = pd.to_datetime(df.day)
    df["departure_date"] = pd.to_datetime(df.departure_date)
    df["lead"] = (df.departure_date - df.day).dt.days
    df["route"] = df.origin + "-" + df.destination
    return df.sort_values("observed_at").groupby(["route", "departure_date", "day"], as_index=False).last()


def group(route):
    a, b = route.split("-")
    if (a in INDIA and b in GULF) or (a in GULF and b in INDIA):
        return "India-Gulf"
    if a in GULF and b in GULF:
        return "Gulf-Gulf"
    if a in INDIA and b in INDIA:
        return "Domestic"
    return "Other intl"


def _wait_model():
    """functions_py/wait_model.py: the booking engine's own code, so bad prices are cleaned exactly as on the live site."""
    import importlib.util
    import sys
    spec = importlib.util.spec_from_file_location("live_wait_model", ROOT.parent.parent / "functions_py" / "wait_model.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["live_wait_model"] = mod
    spec.loader.exec_module(mod)
    return mod


SKIPPED = {}       # why payment cases were left out (bad prices), filled by build_cases


def build_cases(df):
    """Every (route, departure, payment day) with a full price path. Bad prices (11 Nov 2026): the history up to the
    payment day goes through wait_model.clean_lows (one-day glitches dropped; an unconfirmed jump = no case), and a case
    whose path to day 14 has a day-to-day jump beyond x2.5 is left out, because its profit/loss would be a fake one."""
    wm = _wait_model()
    SKIPPED.clear()
    cases = []
    for (route, dep), g in df.groupby(["route", "departure_date"]):
        raw_lead = g.set_index("lead").price.sort_index()
        if raw_lead.index.min() > BOOK_BY or raw_lead.index.max() < 30:
            continue
        dep_day = pd.Timestamp(dep).date()
        raw = {(dep_day - pd.Timedelta(days=int(k)).to_pytimedelta()).isoformat(): float(v) for k, v in raw_lead.items()}
        for L in range(BOOK_BY + 1, min(61, int(raw_lead.index.max()) + 1)):
            today = dep_day - pd.Timedelta(days=L).to_pytimedelta()
            clean, issue = wm.clean_lows(raw, today)
            if issue:
                key = "unconfirmed latest price" if issue.startswith("The latest") else "jump in the last two weeks"
                SKIPPED[key] = SKIPPED.get(key, 0) + 1
                continue
            path_raw = raw_lead.loc[BOOK_BY:L - 1].sort_index(ascending=False).values
            seq = np.concatenate([[clean.get(today.isoformat(), np.nan)], path_raw])
            seq = seq[~np.isnan(seq)]
            if len(seq) > 1 and (np.any(seq[1:] / seq[:-1] > wm.JUMP) or np.any(seq[1:] / seq[:-1] < 1 / wm.JUMP)):
                SKIPPED["jump on the way to day 14"] = SKIPPED.get("jump on the way to day 14", 0) + 1
                continue
            past_lead = {(dep_day - date_of(d)).days: p for d, p in clean.items()}
            s = pd.Series({**past_lead, **{int(k): float(v) for k, v in raw_lead.loc[:L - 1].items()}}).sort_index()
            s = s.reindex(range(int(s.index.min()), int(s.index.max()) + 1)).ffill(limit=2)
            win = s.loc[BOOK_BY:L][::-1]
            if win.isna().any() or len(win) != L - BOOK_BY + 1:
                continue
            past = s.loc[L + 1:L + 14].dropna()
            if len(past) < 7:
                continue
            cases.append(dict(route=route, dep=dep, group=group(route), L=L, pL=win.iloc[0], path=win.values,
                              mean14=past.mean(), min14=past.min(), max14=past.max(), p7=s.get(L + 7, np.nan), std14=past.std(),
                              **trend(s, L)))
    return pd.DataFrame(cases)


def trend(s, L):
    """Trend inputs from a lead-indexed price series (a higher lead = an earlier day). Same maths as functions_py/wait_model.py."""
    p30 = s.get(L + 30, np.nan)
    last30 = s.loc[L + 1:L + 30].dropna()
    moves = [(s.get(k), s.get(k + 1)) for k in range(L, L + 21)]
    moves = [(a, b) for a, b in moves if a is not None and b is not None and not (np.isnan(a) or np.isnan(b))]
    return {"p30": p30, "min30": last30.min() if len(last30) >= 15 else np.nan,
            "up21": (sum(a > b for a, b in moves) / len(moves)) if len(moves) >= 10 else np.nan}


def date_of(iso):
    return datetime.strptime(iso, "%Y-%m-%d").date()


def features(C):
    return pd.DataFrame({"L": C.L, "r_mean": C.pL / C.mean14, "r_min": C.pL / C.min14, "r_max": C.pL / C.max14,
                         "r_7": C.pL / C.p7, "vol": C.std14 / C.mean14, "logp": np.log(C.pL),
                         "dow": pd.to_datetime(C.dep).dt.day_of_week,
                         "grp": C.group.map({"India-Gulf": 0, "Gulf-Gulf": 1, "Domestic": 2, "Other intl": 3}),
                         "r_30": C.pL / C.p30, "r_min30": C.pL / C.min30, "up21": C.up21})


def book_price(path, drop=None, stop=None):
    p0 = path[0]
    for x in path[1:]:
        if drop is not None and x <= p0 * (1 - drop):
            return x
        if stop is not None and x >= p0 * (1 + stop):
            return x
    return path[-1]


def summary(name, margin, waited):
    m, w = np.asarray(margin, float), np.asarray(waited, bool)
    ww = m[w]
    return {"policy": name, "waited": f"{w.mean():.0%}", "avg_per_customer": round(m.mean()),
            "avg_per_wait": round(ww.mean()) if len(ww) else 0,
            "waits_that_lost": f"{(ww < 0).mean():.0%}" if len(ww) else "-",
            "worst_wait": round(ww.min()) if len(ww) else 0, "p5_wait": round(np.percentile(ww, 5)) if len(ww) else 0}


def new_model(feats=None):
    from sklearn.ensemble import HistGradientBoostingRegressor
    feats = feats or FEATURES
    return HistGradientBoostingRegressor(max_iter=200, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=200,
                                         categorical_features=[feats.index("grp")], random_state=0)


def wait_steps(path, drop=DROP, stop=STOP):
    """(days waited, price booked) for the waiting policy on one path."""
    p0 = path[0]
    for i, x in enumerate(path[1:], 1):
        if x <= p0 * (1 - drop) or x >= p0 * (1 + stop):
            return i, x
    return len(path) - 1, path[-1]


def no_second_wait(C, wait, days=BLOCK_DAYS):
    """Rule (Zaid, 10 Nov 2026): when a wait on a route + departure hits the +5% stop (the fare is rising), Flyvo doesn't
    wait again on that route + departure for `days` days (None = never again). Goes through payment days in time order.
    Note: the study has a 'customer' every day, so in real use (fewer bookings) the rule triggers less often."""
    allowed = np.array(wait, bool).copy()
    for _, idx in C.groupby(["route", "dep"]).groups.items():
        stops = []                                   # lead (days before departure) on which each stop-out was known
        for i in sorted(idx, key=lambda j: -C.at[j, "L"]):     # earliest payment day first
            L = C.at[i, "L"]
            if any(L <= k and (days is None or k - L < days) for k in stops):
                allowed[i] = False
                continue
            if allowed[i]:
                k, price = wait_steps(C.at[i, "path"])
                if price >= C.at[i, "pL"] * (1 + STOP):
                    stops.append(L - k)
    return allowed


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--csv", help="read an exported price_histories.csv.gz instead of the database")
    ap.add_argument("--no-save", action="store_true")
    a = ap.parse_args()
    from sklearn.model_selection import GroupKFold

    df = load(a.csv)
    C = build_cases(df)
    deps = sorted(pd.to_datetime(C.dep).dt.date.unique())
    print(f"Payment cases: {len(C):,} | price paths: {C.groupby(['route', 'dep']).ngroups} | routes: {C.route.nunique()} | "
          f"departures {deps[0]} to {deps[-1]}")
    if SKIPPED:
        print("Left out for bad prices: " + ", ".join(f"{v:,} ({k})" for k, v in SKIPPED.items()))
    allw = np.ones(len(C), bool)
    C["margin"] = [pL - book_price(p, DROP, STOP) for pL, p in zip(C.pL, C.path)]
    rows = [summary("Book at once", np.zeros(len(C)), np.zeros(len(C), bool)),
            summary("Always wait to day 14", [pL - p[-1] for pL, p in zip(C.pL, C.path)], allw),
            summary(f"Wait for {DROP:.0%} drop, stop at +{STOP:.0%}", C.margin, allw)]
    hi = (C.pL > 1.10 * C.mean14).values
    rows.append(summary("Rule: wait only if >10% above 2-week avg", np.where(hi, C.margin, 0), hi))

    X, y = features(C), np.clip(C.margin / C.pL, -0.5, 0.5)
    folds = list(GroupKFold(5).split(X, y, C.route))

    def held_out(feats):
        pred = np.zeros(len(C))
        for tr, te in folds:
            pred[te] = new_model(feats).fit(X[feats].iloc[tr], y.iloc[tr]).predict(X[feats].iloc[te])
        return pred
    pred = held_out(SAVE_FEATURES)
    w1 = pred > HURDLE
    rows.append(summary(f"Model (routes it never saw): wait if gain >{HURDLE:.0%}", np.where(w1, C.margin, 0), w1))
    wt = held_out(FEATURES) > HURDLE
    rows.append(summary("  same + trend inputs", np.where(wt, C.margin, 0), wt))
    w = no_second_wait(C, w1)
    rows.append(summary(f"  model + no second wait for {BLOCK_DAYS} days after a stop", np.where(w, C.margin, 0), w))
    wf = no_second_wait(C, w1, None)
    rows.append(summary("  model + never wait again after a stop", np.where(wf, C.margin, 0), wf))
    print(pd.DataFrame(rows).to_string(index=False))
    w = w1        # the rows below and the saved report describe the model itself

    C["m_model"], C["m_rule"], C["wait"] = np.where(w, C.margin, 0), np.where(hi, C.margin, 0), w
    print("\nBy market (₹ per customer vs booking at once):")
    C["m_old"] = np.where(w1, C.margin, 0)
    C["m_model"] = np.where(no_second_wait(C, w1), C.margin, 0)
    print(C.groupby("group").agg(routes=("route", "nunique"), avg_fare=("pL", "mean"), model_waits=("wait", "mean"),
                                 old_model=("m_old", "mean"), model=("m_model", "mean"), rule=("m_rule", "mean")).round(2).to_string())
    print(f"\nBy departure date (₹ per customer; old_model = model alone, model = + no second wait for {BLOCK_DAYS} days):")
    C["depd"] = pd.to_datetime(C.dep).dt.date
    print(C.groupby("depd").agg(routes=("route", "nunique"), cases=("L", "size"), waits=("wait", "sum"),
                                old_model=("m_old", "mean"), model=("m_model", "mean")).round(0).to_string())

    if not a.no_save:
        import joblib
        ARTIFACTS.mkdir(exist_ok=True)
        model = new_model(SAVE_FEATURES).fit(X[SAVE_FEATURES], y)
        joblib.dump(model, ARTIFACTS / "challenger_c_wait_model.joblib")
        meta = {"name": "Challenger C (wait-or-book to T-14)", "trained_at": datetime.now(timezone.utc).isoformat(),
                "features": SAVE_FEATURES, "target": "margin share of fare for wait policy (drop 3% / stop +5% / book by T-14)",
                "hurdle": HURDLE, "drop": DROP, "stop": STOP, "book_by_days": BOOK_BY,
                "rules": ["no second wait on a route + departure after a wait there ended with a higher price"],
                "data": {"cases": int(len(C)), "routes": int(C.route.nunique()), "departures": [str(deps[0]), str(deps[-1])]},
                "held_out_results": rows,
                "status": "research only: not used to make booking decisions until it wins over several months of departures"}
        (ARTIFACTS / "challenger_c_wait_model.json").write_text(json.dumps(meta, indent=1, default=str))
        print(f"\nSaved {ARTIFACTS / 'challenger_c_wait_model.joblib'} and its .json report.")


if __name__ == "__main__":
    main()
