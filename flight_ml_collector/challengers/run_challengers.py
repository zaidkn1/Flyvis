#!/usr/bin/env python3
"""
=============================================================================
Flyvis Challenger Evaluation Suite: Controlled 3-Way Benchmark
=============================================================================
Compares on an untouched out-of-time chronological test set (n=430 scenarios):
1. Benchmark: Frozen Model 3 (Untouched)
2. Challenger A: Calibrated Model 3 (Temporal Isotonic Calibration)
3. Challenger B: Direct Price-Change Regressor (Predicts Delta P saved directly)

Guardrails Enforced:
- 70% Train/Cal split (n=1000, Oct 04 to Oct 19)
- 30% Test split (n=430, Oct 19 to Oct 22) - strictly out-of-time, untouched
- Zero data leakage
- Thresholds tuned strictly on train/calibration split before evaluation
"""

import numpy as np
import pandas as pd
from pathlib import Path
from sklearn.isotonic import IsotonicRegression
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_squared_error, mean_absolute_error, roc_auc_score

DATA_PATH = Path(__file__).resolve().parent / "dataset_mature_1430.csv"


def run_benchmark():
    df = pd.read_csv(DATA_PATH)
    df["decision_time"] = pd.to_datetime(df["decision_time"])
    df = df.sort_values("decision_time").reset_index(drop=True)

    # 1. Chronological Split: 70% Train/Cal (n=1000), 30% Test (n=430)
    split_idx = int(len(df) * 0.70)
    train_df = df.iloc[:split_idx].copy().reset_index(drop=True)
    test_df = df.iloc[split_idx:].copy().reset_index(drop=True)

    print("======================================================================")
    print("CHRONOLOGICAL BENCHMARK SPLIT")
    print("======================================================================")
    print(f"Total Scenarios:    {len(df)}")
    print(f"Train / Cal Split:  {len(train_df)} scenarios ({train_df['decision_time'].min()} to {train_df['decision_time'].max()})")
    print(f"Untouched Test:     {len(test_df)} scenarios ({test_df['decision_time'].min()} to {test_df['decision_time'].max()})")
    print("Routes represented in test set:\n", test_df["route"].value_counts().to_string())

    # ========================================================================
    # 2. BENCHMARK: FROZEN MODEL 3 (UNTOUCHED)
    # ========================================================================
    print("\n======================================================================")
    print("1. BENCHMARK: FROZEN MODEL 3 (UNTOUCHED)")
    print("======================================================================")
    # Model 3 decision rule was WAIT if m3_p_wait >= 0.60, else BUY_NOW
    test_df["m3_action_eval"] = np.where(test_df["m3_p_wait"] >= 0.60, "WAIT", "BUY_NOW")
    m3_waits = test_df[test_df["m3_action_eval"] == "WAIT"]
    m3_buys = test_df[test_df["m3_action_eval"] == "BUY_NOW"]

    m3_drops = m3_waits[m3_waits["diff_24h"] < -50]
    m3_rises = m3_waits[m3_waits["diff_24h"] > 50]
    m3_flats = m3_waits[(m3_waits["diff_24h"] >= -50) & (m3_waits["diff_24h"] <= 50)]

    m3_brier = mean_squared_error(test_df["y_drop"], test_df["m3_p_wait"])
    m3_auc = roc_auc_score(test_df["y_drop"], test_df["m3_p_wait"])
    m3_net_payoff = m3_waits["delta_p_saved"].sum()

    print(f"Decisions Evaluated: {len(test_df)}")
    print(f"Actions:             {len(m3_buys)} BUY_NOW | {len(m3_waits)} WAIT ({len(m3_waits)/len(test_df)*100:.1f}%)")
    print(f"When Model said WAIT:")
    print(f"  - Price Dropped (Won):   {len(m3_drops)} ({len(m3_drops)/max(len(m3_waits),1)*100:.1f}%)")
    print(f"  - Price Flat (Neutral):  {len(m3_flats)} ({len(m3_flats)/max(len(m3_waits),1)*100:.1f}%)")
    print(f"  - Price Rose (Lost):     {len(m3_rises)} ({len(m3_rises)/max(len(m3_waits),1)*100:.1f}%)")
    print(f"Calibration Brier Score:   {m3_brier:.4f}")
    print(f"Discriminative ROC-AUC:    {m3_auc:.4f}")
    print(f"Realized Net Payoff:       INR {m3_net_payoff:,.2f}")
    print(f"Avg Payoff per WAIT:       INR {m3_net_payoff/max(len(m3_waits),1):,.2f}")

    # ========================================================================
    # 3. CHALLENGER A: CALIBRATED MODEL 3 (ISOTONIC CALIBRATION)
    # ========================================================================
    print("\n======================================================================")
    print("2. CHALLENGER A: CALIBRATED MODEL 3 (ISOTONIC CALIBRATION)")
    print("======================================================================")
    # Sub-split train_df into fit (first 750) and cal/tune (last 250) strictly chronological
    cal_sub_idx = 750
    cal_fit_df = train_df.iloc[:cal_sub_idx]
    cal_tune_df = train_df.iloc[cal_sub_idx:]

    print(f"Calibration Fit Set:  {len(cal_fit_df)} scenarios ({cal_fit_df['decision_time'].min()} to {cal_fit_df['decision_time'].max()})")
    print(f"Threshold Tune Set:   {len(cal_tune_df)} scenarios ({cal_tune_df['decision_time'].min()} to {cal_tune_df['decision_time'].max()})")

    # Fit Isotonic Calibrator strictly on cal_fit_df
    iso = IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0)
    iso.fit(cal_fit_df["m3_p_wait"].values, cal_fit_df["y_drop"].values)

    # Apply calibration to tune set to select optimal threshold
    cal_tune_p = iso.predict(cal_tune_df["m3_p_wait"].values)
    
    # Tune decision threshold on tune set to maximize net financial payoff
    best_tau = 0.50
    best_payoff = -float("inf")
    candidate_taus = np.linspace(0.20, 0.70, 26)

    for tau in candidate_taus:
        waits_mask = (cal_tune_p >= tau)
        payoff = cal_tune_df.loc[waits_mask, "delta_p_saved"].sum()
        if payoff > best_payoff:
            best_payoff = payoff
            best_tau = tau

    print(f"Tuned Decision Threshold (selected on Tune Set): tau* = {best_tau:.3f} (Tune Set Payoff: INR {best_payoff:,.2f})")

    # Evaluate strictly on Untouched Test Set
    test_df["ch_a_cal_p"] = iso.predict(test_df["m3_p_wait"].values)
    test_df["ch_a_action"] = np.where(test_df["ch_a_cal_p"] >= best_tau, "WAIT", "BUY_NOW")

    ch_a_waits = test_df[test_df["ch_a_action"] == "WAIT"]
    ch_a_buys = test_df[test_df["ch_a_action"] == "BUY_NOW"]

    ch_a_drops = ch_a_waits[ch_a_waits["diff_24h"] < -50]
    ch_a_rises = ch_a_waits[ch_a_waits["diff_24h"] > 50]
    ch_a_flats = ch_a_waits[(ch_a_waits["diff_24h"] >= -50) & (ch_a_waits["diff_24h"] <= 50)]

    ch_a_brier = mean_squared_error(test_df["y_drop"], test_df["ch_a_cal_p"])
    ch_a_auc = roc_auc_score(test_df["y_drop"], test_df["ch_a_cal_p"])
    ch_a_net_payoff = ch_a_waits["delta_p_saved"].sum()

    print(f"Decisions Evaluated: {len(test_df)}")
    print(f"Actions:             {len(ch_a_buys)} BUY_NOW | {len(ch_a_waits)} WAIT ({len(ch_a_waits)/len(test_df)*100:.1f}%)")
    print(f"When Model said WAIT:")
    print(f"  - Price Dropped (Won):   {len(ch_a_drops)} ({len(ch_a_drops)/max(len(ch_a_waits),1)*100:.1f}%)")
    print(f"  - Price Flat (Neutral):  {len(ch_a_flats)} ({len(ch_a_flats)/max(len(ch_a_waits),1)*100:.1f}%)")
    print(f"  - Price Rose (Lost):     {len(ch_a_rises)} ({len(ch_a_rises)/max(len(ch_a_waits),1)*100:.1f}%)")
    print(f"Calibration Brier Score:   {ch_a_brier:.4f} (Benchmark: {m3_brier:.4f} -> {(m3_brier - ch_a_brier)/m3_brier*100:+.1f}% improvement)")
    print(f"Discriminative ROC-AUC:    {ch_a_auc:.4f}")
    print(f"Realized Net Payoff:       INR {ch_a_net_payoff:,.2f} (Benchmark: INR {m3_net_payoff:,.2f})")
    print(f"Avg Payoff per WAIT:       INR {ch_a_net_payoff/max(len(ch_a_waits),1):,.2f}")

    # ========================================================================
    # 4. CHALLENGER B: DIRECT SIGNED PRICE-CHANGE REGRESSOR
    # ========================================================================
    print("\n======================================================================")
    print("3. CHALLENGER B: DIRECT SIGNED PRICE-CHANGE REGRESSOR")
    print("======================================================================")
    # Define feature columns: Model 3 features + Spread + Contestability
    reg_features = [
        "current_price",
        "calendar_lead_days",
        "dep_day_of_week",
        "is_weekend_dep",
        "hist_n_prior_quotes",
        "hist_min_60d",
        "hist_max_60d",
        "hist_mean_60d",
        "hist_std_60d",
        "delta_24h",
        "hist_has_history",
        "ratio_to_hist_mean",
        "ratio_to_forward_60d_median",
        "ratio_to_nearby_median",
        "ratio_to_same_dow_median",
        "n_other_forward_dates",
        "n_nearby_dates_available",
        "n_eligible_offers",
        "n_distinct_carriers",
        "spread_p2_minus_p1",
        "spread_ratio_p2_to_p1"
    ]

    # Filter out columns with <= 1 distinct non-null value in train to prevent constant/all-NaN binning errors
    reg_features = [col for col in reg_features if train_df[col].dropna().nunique() > 1]
    print(f"Active features for Regressor ({len(reg_features)}): {reg_features}")

    # Target: delta_p_saved (positive = price dropped, money saved)
    X_train = train_df[reg_features].copy()
    y_train = train_df["delta_p_saved"].values

    X_test = test_df[reg_features].copy()
    y_test = test_df["delta_p_saved"].values

    # Train HistGradientBoostingRegressor strictly on train_df
    reg = HistGradientBoostingRegressor(
        max_iter=100,
        learning_rate=0.05,
        max_depth=5,
        random_state=42
    )
    reg.fit(X_train, y_train)

    # Predict delta_p on tune set to choose hurdle threshold tau_delta
    X_tune = cal_tune_df[reg_features].copy()
    y_tune = cal_tune_df["delta_p_saved"].values
    pred_delta_tune = reg.predict(X_tune)

    candidate_hurdles = [0, 100, 250, 500, 750, 1000, 1500]
    best_hurdle = 250
    best_reg_payoff = -float("inf")

    for h in candidate_hurdles:
        mask = (pred_delta_tune >= h)
        payoff = y_tune[mask].sum()
        if payoff > best_reg_payoff:
            best_reg_payoff = payoff
            best_hurdle = h

    print(f"Tuned Hurdle Threshold (selected on Tune Set): tau_delta* = INR {best_hurdle} (Tune Set Payoff: INR {best_reg_payoff:,.2f})")

    # Evaluate strictly on Untouched Test Set
    pred_delta_test = reg.predict(X_test)
    test_df["ch_b_pred_delta"] = pred_delta_test
    test_df["ch_b_action"] = np.where(pred_delta_test >= best_hurdle, "WAIT", "BUY_NOW")

    ch_b_waits = test_df[test_df["ch_b_action"] == "WAIT"]
    ch_b_buys = test_df[test_df["ch_b_action"] == "BUY_NOW"]

    ch_b_drops = ch_b_waits[ch_b_waits["diff_24h"] < -50]
    ch_b_rises = ch_b_waits[ch_b_waits["diff_24h"] > 50]
    ch_b_flats = ch_b_waits[(ch_b_waits["diff_24h"] >= -50) & (ch_b_waits["diff_24h"] <= 50)]

    ch_b_mae = mean_absolute_error(y_test, pred_delta_test)
    ch_b_rmse = np.sqrt(mean_squared_error(y_test, pred_delta_test))
    ch_b_net_payoff = ch_b_waits["delta_p_saved"].sum()

    print(f"Decisions Evaluated: {len(test_df)}")
    print(f"Actions:             {len(ch_b_buys)} BUY_NOW | {len(ch_b_waits)} WAIT ({len(ch_b_waits)/len(test_df)*100:.1f}%)")
    print(f"When Model said WAIT:")
    print(f"  - Price Dropped (Won):   {len(ch_b_drops)} ({len(ch_b_drops)/max(len(ch_b_waits),1)*100:.1f}%)")
    print(f"  - Price Flat (Neutral):  {len(ch_b_flats)} ({len(ch_b_flats)/max(len(ch_b_waits),1)*100:.1f}%)")
    print(f"  - Price Rose (Lost):     {len(ch_b_rises)} ({len(ch_b_rises)/max(len(ch_b_waits),1)*100:.1f}%)")
    print(f"Price Change MAE:          INR {ch_b_mae:,.2f}")
    print(f"Price Change RMSE:         INR {ch_b_rmse:,.2f}")
    print(f"Realized Net Payoff:       INR {ch_b_net_payoff:,.2f} (Benchmark: INR {m3_net_payoff:,.2f})")
    print(f"Avg Payoff per WAIT:       INR {ch_b_net_payoff/max(len(ch_b_waits),1):,.2f}")

    # ========================================================================
    # 5. HEAD-TO-HEAD COMPARISON SUMMARY
    # ========================================================================
    print("\n======================================================================")
    print("HEAD-TO-HEAD SUMMARY (UNTOUCHED TEST SET: n=430)")
    print("======================================================================")
    summary_df = pd.DataFrame([
        {
            "Model": "Benchmark: Frozen Model 3",
            "Brier Score": f"{m3_brier:.4f}",
            "ROC-AUC": f"{m3_auc:.4f}",
            "WAIT Actions": f"{len(m3_waits)} ({len(m3_waits)/len(test_df)*100:.1f}%)",
            "Win Rate (Drop)": f"{len(m3_drops)/max(len(m3_waits),1)*100:.1f}%",
            "Loss Rate (Rise)": f"{len(m3_rises)/max(len(m3_waits),1)*100:.1f}%",
            "Net Payoff (INR)": f"INR {m3_net_payoff:,.2f}",
            "Avg Payoff / WAIT": f"INR {m3_net_payoff/max(len(m3_waits),1):,.2f}"
        },
        {
            "Model": "Challenger A: Calibrated Model 3",
            "Brier Score": f"{ch_a_brier:.4f}",
            "ROC-AUC": f"{ch_a_auc:.4f}",
            "WAIT Actions": f"{len(ch_a_waits)} ({len(ch_a_waits)/len(test_df)*100:.1f}%)",
            "Win Rate (Drop)": f"{len(ch_a_drops)/max(len(ch_a_waits),1)*100:.1f}%",
            "Loss Rate (Rise)": f"{len(ch_a_rises)/max(len(ch_a_waits),1)*100:.1f}%",
            "Net Payoff (INR)": f"INR {ch_a_net_payoff:,.2f}",
            "Avg Payoff / WAIT": f"INR {ch_a_net_payoff/max(len(ch_a_waits),1):,.2f}"
        },
        {
            "Model": "Challenger B: Direct Price Regressor",
            "Brier Score": "N/A (Regressor)",
            "ROC-AUC": "N/A (Magnitude)",
            "WAIT Actions": f"{len(ch_b_waits)} ({len(ch_b_waits)/len(test_df)*100:.1f}%)",
            "Win Rate (Drop)": f"{len(ch_b_drops)/max(len(ch_b_waits),1)*100:.1f}%",
            "Loss Rate (Rise)": f"{len(ch_b_rises)/max(len(ch_b_waits),1)*100:.1f}%",
            "Net Payoff (INR)": f"INR {ch_b_net_payoff:,.2f}",
            "Avg Payoff / WAIT": f"INR {ch_b_net_payoff/max(len(ch_b_waits),1):,.2f}"
        }
    ])
    print(summary_df.to_string(index=False))


if __name__ == "__main__":
    run_benchmark()
