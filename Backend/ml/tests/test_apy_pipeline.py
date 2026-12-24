"""Unit tests for AgriFlux Phase 5 independent APY data preparation and weather join interface."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

ML_ROOT = Path(__file__).resolve().parents[1]
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from yield_model import prepare_apy_dataset as apy_mod
from yield_model import weather_integration as w_mod


def _make_sample_html(rows_html: str) -> str:
    return f"""
    <html><body><table>
      <thead>
        <tr>
          <th rowspan="2">S.No</th><th rowspan="2">State</th><th rowspan="2">District</th>
          <th colspan="3">1999 - 2000</th>
          <th colspan="3">2000 - 2001</th>
          <th colspan="3">2001 - 2002</th>
        </tr>
        <tr>
          <th>Area</th><th>Production</th><th>Yield</th>
          <th>Area</th><th>Production</th><th>Yield</th>
          <th>Area</th><th>Production</th><th>Yield</th>
        </tr>
      </thead>
      <tbody>{rows_html}</tbody>
    </table></body></html>
    """


def test_two_level_html_parsing_and_year_normalization(tmp_path: Path):
    html = _make_sample_html(
        "<tr><td>1</td><td>Tamil Nadu</td><td>Thenkasi</td>"
        "<td>100</td><td>250</td><td>2.50</td>"
        "<td>120</td><td></td><td></td>"
        "<td></td><td></td><td></td></tr>"
    )
    f = tmp_path / "sample.xls"
    f.write_text(html, encoding="utf-8")

    df, info = apy_mod.parse_apy_wide_html(f)
    assert info["districts_in_source"] == 1
    assert info["years_in_source"] == 3
    assert len(df) == 3

    # District normalization & lineage preserved
    assert (df["district"] == "Tenkasi").all()
    assert (df["district_raw"] == "Thenkasi").all()
    assert (df["district_history_flag"] == "split_new_post_2019").all()

    # Year normalization (including century rollover 1999-00)
    assert df["agricultural_year"].tolist() == ["1999-00", "2000-01", "2001-02"]
    assert df["year_start"].tolist() == [1999, 2000, 2001]
    assert df["year_end"].tolist() == [2000, 2001, 2002]

    # Yield calculation & missing data preservation
    assert df.loc[0, "calculated_yield_t_ha"] == 2.5
    assert df.loc[0, "data_quality_status"] == "complete"
    assert df.loc[1, "data_quality_status"] == "partial"
    assert df.loc[2, "data_quality_status"] == "empty"


def test_unit_validation_and_anomaly_flags(tmp_path: Path):
    html = _make_sample_html(
        "<tr><td>1</td><td>Tamil Nadu</td><td>Thanjavur</td>"
        "<td>100</td><td>0</td><td>0.00</td>"
        "<td>100</td><td>800</td><td>8.00</td>"
        "<td>100</td><td>bad</td><td>3.00</td></tr>"
    )
    f = tmp_path / "anomalies.xls"
    f.write_text(html, encoding="utf-8")

    df, _ = apy_mod.parse_apy_wide_html(f)
    assert "zero_production" in df.loc[0, "quality_flags"]
    assert "extreme_yield" in df.loc[0, "quality_flags"]
    assert df.loc[1, "data_quality_status"] == "complete_extreme_yield"
    assert "invalid_numeric" in df.loc[2, "quality_flags"]
    assert df.loc[2, "data_quality_status"] == "partial"


def test_duplicate_detection():
    df = pd.DataFrame(
        [
            {"state": "Tamil Nadu", "district": "Thanjavur", "agricultural_year": "2020-21"},
            {"state": "Tamil Nadu", "district": "Thanjavur", "agricultural_year": "2020-21"},
        ]
    )
    assert apy_mod.detect_duplicate_keys(df) == 1


def test_no_future_leakage_and_consecutive_year_lags():
    obs = pd.DataFrame(
        [
            {"state": "TN", "district": "Thanjavur", "agricultural_year": "2010-11", "year_start": 2010, "year_end": 2011, "crop": "Rice", "season": "Whole Year", "district_history_flag": "stable_26yr", "data_quality_status": "complete", "quality_flags": "none", "reported_yield_t_ha": 2.0},
            {"state": "TN", "district": "Thanjavur", "agricultural_year": "2011-12", "year_start": 2011, "year_end": 2012, "crop": "Rice", "season": "Whole Year", "district_history_flag": "stable_26yr", "data_quality_status": "complete", "quality_flags": "none", "reported_yield_t_ha": 3.0},
            {"state": "TN", "district": "Thanjavur", "agricultural_year": "2012-13", "year_start": 2012, "year_end": 2013, "crop": "Rice", "season": "Whole Year", "district_history_flag": "stable_26yr", "data_quality_status": "complete", "quality_flags": "none", "reported_yield_t_ha": 5.0},
            # Gap in 2013-14 -> 2014-15 lag1 must be NaN (never silently jump to 2012-13)
            {"state": "TN", "district": "Thanjavur", "agricultural_year": "2014-15", "year_start": 2014, "year_end": 2015, "crop": "Rice", "season": "Whole Year", "district_history_flag": "stable_26yr", "data_quality_status": "complete", "quality_flags": "none", "reported_yield_t_ha": 4.0},
        ]
    )
    feat = apy_mod.build_leakage_free_features(obs).set_index("year_start")
    assert "area_ha" not in feat.columns
    assert "production_tonnes" not in feat.columns
    assert pd.isna(feat.loc[2010, "lag1_yield_t_ha"])
    assert pd.isna(feat.loc[2010, "district_historical_mean"])
    assert feat.loc[2011, "lag1_yield_t_ha"] == 2.0
    assert pd.isna(feat.loc[2011, "lag2_yield_t_ha"])
    assert feat.loc[2012, "lag1_yield_t_ha"] == 3.0
    assert feat.loc[2012, "lag2_yield_t_ha"] == 2.0
    assert feat.loc[2012, "previous_year_yield_change"] == 1.0
    assert feat.loc[2012, "rolling3y_mean_yield"] == 2.5
    assert feat.loc[2012, "district_historical_mean"] == 2.5
    # Gap check
    assert pd.isna(feat.loc[2014, "lag1_yield_t_ha"])
    assert feat.loc[2014, "lag2_yield_t_ha"] == 5.0


def test_no_cross_boundary_feature_leakage_for_split_parent():
    obs = pd.DataFrame(
        [
            {"state": "TN", "district": "Vellore", "agricultural_year": "2018-19", "year_start": 2018, "year_end": 2019, "crop": "Rice", "season": "Whole Year", "district_history_flag": "split_parent_post_2019", "data_quality_status": "complete", "quality_flags": "none", "reported_yield_t_ha": 3.2},
            {"state": "TN", "district": "Vellore", "agricultural_year": "2019-20", "year_start": 2019, "year_end": 2020, "crop": "Rice", "season": "Whole Year", "district_history_flag": "split_parent_post_2019", "data_quality_status": "complete", "quality_flags": "none", "reported_yield_t_ha": 3.5},
            # Post-split regime resets at 2020 -> lag1 and historical mean MUST be NaN
            {"state": "TN", "district": "Vellore", "agricultural_year": "2020-21", "year_start": 2020, "year_end": 2021, "crop": "Rice", "season": "Whole Year", "district_history_flag": "split_parent_post_2019", "data_quality_status": "complete", "quality_flags": "none", "reported_yield_t_ha": 2.9},
        ]
    )
    feat = apy_mod.build_leakage_free_features(obs).set_index("year_start")
    assert feat.loc[2019, "lag1_yield_t_ha"] == 3.2
    assert feat.loc[2020, "feature_regime_id"] == "Vellore__post_2020"
    assert pd.isna(feat.loc[2020, "lag1_yield_t_ha"])
    assert pd.isna(feat.loc[2020, "rolling3y_mean_yield"])
    assert pd.isna(feat.loc[2020, "district_historical_mean"])


def test_weather_join_validation_and_training_ready_flag():
    apy_df = pd.DataFrame(
        [
            {"district": "Thanjavur", "year_start": 2020, "reported_yield_t_ha": 4.1},
            {"district": "Namakkal", "year_start": 2020, "reported_yield_t_ha": 3.6},
        ]
    )
    # Missing Namakkal -> must NOT mark training_ready=True and must keep NaN (never fabricate)
    partial_weather = pd.DataFrame(
        [
            {
                "district": "Thanjavur",
                "year_start": 2020,
                "total_rain_mm": 1200.0,
                "mean_temp_c": 28.5,
                "max_temp_p95_c": 37.2,
                "min_temp_mean_c": 24.1,
                "total_et0_mm": 1650.0,
                "mean_rh_pct": 74.0,
                "hot_days_gt_35c": 45,
                "rainy_days": 82,
            }
        ]
    )
    joined, report = w_mod.validate_and_join_weather(apy_df, partial_weather, required_districts=2)
    assert report["training_ready"] is False
    assert report["unmatched_apy_rows"] == 1
    assert pd.isna(joined.loc[1, "total_rain_mm"])

    # Duplicate key rejected
    dup_weather = pd.concat([partial_weather, partial_weather], ignore_index=True)
    with pytest.raises(ValueError, match="duplicate"):
        w_mod.validate_and_join_weather(apy_df, dup_weather, required_districts=2)

    # Missing required column rejected
    with pytest.raises(ValueError, match="missing required columns"):
        w_mod.validate_and_join_weather(apy_df, partial_weather.drop(columns=["total_et0_mm"]), required_districts=2)
