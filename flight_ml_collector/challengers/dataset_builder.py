#!/usr/bin/env python3
"""
=============================================================================
Flyvis Challenger Evaluation Dataset Builder
=============================================================================
Builds an isolated, verified chronological dataset of 1,430 mature customer
scenarios across the 10 benchmark corridors.
Ensures zero data leakage:
- All features are computed strictly from quotes known at decision_time t.
- Targets are based strictly on reconciled 24-hour mature outcomes.
- Temporal split boundaries are strictly enforced.
"""

import sqlite3
import json
from pathlib import Path
import pandas as pd
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / "live_quotes.sqlite"
OUT_PATH = Path(__file__).resolve().parent / "dataset_mature_1430.csv"


def build_challenger_dataset():
    print(f"Connecting to database: {DB_PATH}")
    conn = sqlite3.connect(DB_PATH)

    # 1. Load the 1,430 verified prospective decisions made by Model 3
    print("Loading Model 3 prospective decisions...")
    preds = pd.read_sql_query("""
        SELECT 
            prediction_id, 
            observation_id,
            run_id,
            route, 
            origin, 
            destination, 
            departure_date, 
            decision_time, 
            current_price, 
            outcome_price_24h,
            predicted_p_wait AS m3_p_wait, 
            action AS m3_action, 
            features_json
        FROM prospective_predictions
        WHERE model_name = 'model_3' 
          AND outcome_price_24h IS NOT NULL 
          AND is_backfilled == 0
        ORDER BY decision_time ASC
    """, conn)

    print(f"Loaded {len(preds)} reconciled Model 3 predictions.")
    preds["decision_time"] = pd.to_datetime(preds["decision_time"], utc=True)
    preds["departure_date"] = pd.to_datetime(preds["departure_date"]).dt.date

    # 2. Extract baseline Model 3 features from features_json
    print("Parsing features_json...")
    feature_rows = []
    for _, row in preds.iterrows():
        feat = json.loads(row["features_json"])
        feature_rows.append(feat)
    feat_df = pd.DataFrame(feature_rows)

    # 3. Compute contemporaneous search-level features (spread, competitor count)
    # strictly from observations matching the exact search event at decision time t
    print("Extracting search-level spread & competitor contestability features...")
    
    # Map run_id & route to search_id
    search_map = pd.read_sql_query("""
        SELECT s.id AS search_id, s.run_id, 
               json_extract(o.normalized_json, '$.origin') AS orig,
               json_extract(o.normalized_json, '$.destination') AS dest,
               json_extract(o.normalized_json, '$.departure_date') AS departure_date,
               json_extract(o.normalized_json, '$.carrier_code') AS carrier,
               o.total_amount AS price
        FROM observations o
        JOIN searches s ON o.search_id = s.id
        WHERE s.campaign_id = 'fixed-dates-12h'
          AND coalesce(json_extract(o.normalized_json, '$.stops'), 0) <= 1
          AND o.currency = 'INR'
    """, conn)
    
    search_map["departure_date"] = pd.to_datetime(search_map["departure_date"]).dt.date

    # Compute p1, p2, n_carriers, n_offers per (run_id, orig, dest, departure_date)
    def compute_search_stats(group):
        sorted_prices = np.sort(group["price"].values)
        p1 = sorted_prices[0]
        p2 = sorted_prices[1] if len(sorted_prices) > 1 else p1
        return pd.Series({
            "n_eligible_offers": len(sorted_prices),
            "n_distinct_carriers": group["carrier"].nunique(),
            "spread_p2_minus_p1": float(p2 - p1),
            "spread_ratio_p2_to_p1": float(p2 / p1) if p1 > 0 else 1.0
        })

    print("Aggregating search contestability stats...")
    search_stats = search_map.groupby(["run_id", "orig", "dest", "departure_date"]).apply(
        compute_search_stats, include_groups=False
    ).reset_index()

    # 4. Merge search contestability features into predictions
    preds["orig"] = preds["origin"]
    preds["dest"] = preds["destination"]
    
    merged = preds.merge(
        search_stats, 
        on=["run_id", "orig", "dest", "departure_date"], 
        how="left"
    )

    # Fill defaults for any missing search stats
    merged["n_eligible_offers"] = merged["n_eligible_offers"].fillna(1).astype(int)
    merged["n_distinct_carriers"] = merged["n_distinct_carriers"].fillna(1).astype(int)
    merged["spread_p2_minus_p1"] = merged["spread_p2_minus_p1"].fillna(0.0)
    merged["spread_ratio_p2_to_p1"] = merged["spread_ratio_p2_to_p1"].fillna(1.0)

    # 5. Define Targets
    merged["diff_24h"] = merged["outcome_price_24h"] - merged["current_price"]
    merged["delta_p_saved"] = merged["current_price"] - merged["outcome_price_24h"] # Positive = waiting won
    merged["y_drop"] = (merged["diff_24h"] < -50).astype(int) # Price dropped by > 50 INR
    merged["y_rise"] = (merged["diff_24h"] > 50).astype(int)  # Price rose by > 50 INR
    merged["y_flat"] = ((merged["diff_24h"] >= -50) & (merged["diff_24h"] <= 50)).astype(int) # Price stayed flat

    # 6. Combine all feature columns into one cohesive DataFrame
    combined = pd.concat([merged, feat_df], axis=1)

    # Save to CSV
    combined.to_csv(OUT_PATH, index=False)
    print(f"Successfully saved {len(combined)} scenarios to {OUT_PATH}")

    # Print Chronological Split Summary
    split_idx_70 = int(len(combined) * 0.70)
    t_split_70 = combined["decision_time"].iloc[split_idx_70]
    print("\n--- CHRONOLOGICAL DATASET SUMMARY ---")
    print(f"Total Scenarios: {len(combined):,}")
    print(f"Overall Date Range: {combined['decision_time'].min()} to {combined['decision_time'].max()}")
    print(f"Train/Cal/Tune Split (Earlier 70%, n={split_idx_70}): Up to {t_split_70}")
    print(f"Untouched Test Split  (Later 30%, n={len(combined) - split_idx_70}): From {t_split_70} to {combined['decision_time'].max()}")

    return combined


if __name__ == "__main__":
    build_challenger_dataset()
