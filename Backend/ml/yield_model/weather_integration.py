"""
AgriFlux Phase 5 — Standalone Weather Feature Integration Interface
-------------------------------------------------------------------
Defines the weather feature schema, agricultural-year aggregation, and strict
join-validation logic for joining verified Open-Meteo caches onto APY features.

ZERO network calls. Does NOT fetch or fabricate weather values.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

EXPECTED_WEATHER_FEATURES = [
    "total_rain_mm",
    "mean_temp_c",
    "max_temp_p95_c",
    "min_temp_mean_c",
    "total_et0_mm",
    "mean_rh_pct",
    "hot_days_gt_35c",
    "rainy_days",
]

REQUIRED_DISTRICTS_COUNT = 38


def aggregate_daily_weather_for_agri_years(
    district: str,
    payload: dict,
    *,
    min_year_start: int = 1997,
    max_year_start: int = 2022,
) -> pd.DataFrame:
    """Aggregate a validated Open-Meteo daily payload into agricultural-year features.

    Indian agricultural year: June Y through May Y+1 -> year_start = Y.
    """
    daily = payload["daily"]
    wdf = pd.DataFrame(
        {
            "date": pd.to_datetime(daily["time"]),
            "t_mean": daily["temperature_2m_mean"],
            "t_max": daily["temperature_2m_max"],
            "t_min": daily["temperature_2m_min"],
            "rain": daily["precipitation_sum"],
            "et0": daily["et0_fao_evapotranspiration"],
            "rh": daily["relative_humidity_2m_mean"],
        }
    )
    wdf["year_start"] = np.where(wdf["date"].dt.month >= 6, wdf["date"].dt.year, wdf["date"].dt.year - 1)

    records: list[dict] = []
    for ys, g in wdf.groupby("year_start"):
        ys_int = int(ys)
        if ys_int < min_year_start or ys_int > max_year_start:
            continue
        missing_cells = int(g[["t_mean", "t_max", "t_min", "rain", "et0", "rh"]].isna().sum().sum())
        tot_rain = g["rain"].sum(min_count=1)
        tot_et0 = g["et0"].sum(min_count=1)
        p95_tmax = g["t_max"].quantile(0.95) if g["t_max"].notna().any() else np.nan
        records.append(
            {
                "district": district,
                "year_start": ys_int,
                "weather_days": int(len(g)),
                "weather_missing_cells": missing_cells,
                "total_rain_mm": round(float(tot_rain), 2) if pd.notna(tot_rain) else np.nan,
                "mean_temp_c": round(float(g["t_mean"].mean()), 2) if g["t_mean"].notna().any() else np.nan,
                "max_temp_p95_c": round(float(p95_tmax), 2) if pd.notna(p95_tmax) else np.nan,
                "min_temp_mean_c": round(float(g["t_min"].mean()), 2) if g["t_min"].notna().any() else np.nan,
                "total_et0_mm": round(float(tot_et0), 2) if pd.notna(tot_et0) else np.nan,
                "mean_rh_pct": round(float(g["rh"].mean()), 2) if g["rh"].notna().any() else np.nan,
                "hot_days_gt_35c": int((g["t_max"] > 35.0).sum()),
                "rainy_days": int((g["rain"] > 1.0).sum()),
            }
        )
    return pd.DataFrame(records)


def validate_and_join_weather(
    apy_feature_df: pd.DataFrame,
    weather_df: pd.DataFrame,
    *,
    required_districts: int = REQUIRED_DISTRICTS_COUNT,
) -> tuple[pd.DataFrame, dict]:
    """Validate weather schema, duplicate keys, completeness, and join onto APY features.

    Never fabricates missing weather values. Marks training_ready=False unless
    every required district and every APY row has complete weather features.
    """
    missing_cols = [c for c in ["district", "year_start", *EXPECTED_WEATHER_FEATURES] if c not in weather_df.columns]
    if missing_cols:
        raise ValueError(f"Weather DataFrame missing required columns: {missing_cols}")

    dup_keys = int(weather_df.duplicated(subset=["district", "year_start"]).sum())
    if dup_keys > 0:
        raise ValueError(f"Weather DataFrame contains {dup_keys} duplicate (district, year_start) key(s).")

    joined = apy_feature_df.merge(
        weather_df[["district", "year_start", *EXPECTED_WEATHER_FEATURES]],
        on=["district", "year_start"],
        how="left",
        validate="many_to_one",
    )

    covered_districts = int(weather_df["district"].nunique())
    unmatched_rows = int(joined["total_rain_mm"].isna().sum())
    null_weather_cells = int(joined[EXPECTED_WEATHER_FEATURES].isna().sum().sum())
    training_ready = (
        covered_districts >= required_districts
        and unmatched_rows == 0
        and null_weather_cells == 0
    )

    report = {
        "required_districts": required_districts,
        "covered_districts": covered_districts,
        "apy_rows": int(len(apy_feature_df)),
        "joined_rows": int(len(joined)),
        "unmatched_apy_rows": unmatched_rows,
        "null_weather_cells_after_join": null_weather_cells,
        "duplicate_weather_keys": dup_keys,
        "training_ready": training_ready,
    }
    return joined, report
