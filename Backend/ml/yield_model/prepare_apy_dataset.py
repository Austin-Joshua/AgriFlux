"""
AgriFlux Phase 5 — Independent DES APY Rice Yield Data Preparation
------------------------------------------------------------------
Parses Data/datasets/yield/raw/apy_query_report.xls (HTML-exported wide table
with two-level header) into a reproducible, leakage-free district-year dataset.

Zero network calls. Does NOT depend on unfinished weather ingestion.
User-confirmed export provenance: State=Tamil Nadu, Crop=Rice, Season=Whole Year.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

import numpy as np
import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[3]
RAW_APY_PATH = REPO_ROOT / "Data" / "datasets" / "yield" / "raw" / "apy_query_report.xls"
PROCESSED_DIR = REPO_ROOT / "Data" / "datasets" / "yield" / "processed"

PROVENANCE = {
    "source_file": "Data/datasets/yield/raw/apy_query_report.xls",
    "source_portal": "DES India APY Query Report (https://www.data.desagri.gov.in/website/apy-query-report-web)",
    "state": "Tamil Nadu",
    "crop": "Rice",
    "season": "Whole Year",
    "selection_metadata_source": "user_confirmed",
    "selection_metadata_note": (
        "Original HTML-exported XLS does not independently embed crop/season selection headers; "
        "State=Tamil Nadu, Crop=Rice, Season=Whole Year were explicitly confirmed by the user."
    ),
}

DISTRICT_NAME_MAP = {
    "The nilgiris": "The Nilgiris",
    "Thenkasi": "Tenkasi",
}

# Explicit district lineage metadata (NEVER merge child yields into parent districts).
DISTRICT_LINEAGE: dict[str, dict] = {
    "Ariyalur": {"history_flag": "formed_2009", "parent": "Perambalur", "effective_year_start": 2009, "split_regime_year": None},
    "Chengalpattu": {"history_flag": "split_new_post_2019", "parent": "Kanchipuram", "effective_year_start": 2019, "split_regime_year": None},
    "Chennai": {"history_flag": "urban_minimal", "parent": None, "effective_year_start": 1997, "split_regime_year": None},
    "Kallakurichi": {"history_flag": "split_new_post_2019", "parent": "Villupuram", "effective_year_start": 2019, "split_regime_year": None},
    "Kanchipuram": {"history_flag": "split_parent_post_2019", "children": ["Chengalpattu"], "effective_year_start": 1997, "split_regime_year": 2020},
    "Krishnagiri": {"history_flag": "formed_2004", "parent": "Dharmapuri", "effective_year_start": 2004, "split_regime_year": None},
    "Mayiladuthurai": {"history_flag": "split_new_post_2020", "parent": "Nagapattinam", "effective_year_start": 2020, "split_regime_year": None},
    "Nagapattinam": {"history_flag": "split_parent_post_2020", "children": ["Mayiladuthurai"], "effective_year_start": 1997, "split_regime_year": 2021},
    "Ranipet": {"history_flag": "split_new_post_2019", "parent": "Vellore", "effective_year_start": 2019, "split_regime_year": None},
    "Tenkasi": {"history_flag": "split_new_post_2019", "parent": "Tirunelveli", "effective_year_start": 2019, "split_regime_year": None},
    "Tirunelveli": {"history_flag": "split_parent_post_2019", "children": ["Tenkasi"], "effective_year_start": 1997, "split_regime_year": 2020},
    "Tirupathur": {"history_flag": "split_new_post_2019", "parent": "Vellore", "effective_year_start": 2019, "split_regime_year": None},
    "Tiruppur": {"history_flag": "formed_2009", "parent": "Coimbatore/Erode", "effective_year_start": 2009, "split_regime_year": None},
    "Vellore": {"history_flag": "split_parent_post_2019", "children": ["Ranipet", "Tirupathur"], "effective_year_start": 1997, "split_regime_year": 2020},
    "Villupuram": {"history_flag": "split_parent_post_2019", "children": ["Kallakurichi"], "effective_year_start": 1997, "split_regime_year": 2020},
}

EXTREME_YIELD_LOW_T_HA = 0.5
EXTREME_YIELD_HIGH_T_HA = 6.5
YIELD_CONSISTENCY_TOL_T_HA = 0.05


class _TwoLevelTableParser(HTMLParser):
    """Parses DES India HTML-exported XLS table preserving two-level thead rows."""

    def __init__(self) -> None:
        super().__init__()
        self.in_thead = False
        self.in_tbody = False
        self.in_tr = False
        self.in_cell = False
        self.cur_colspan = 1
        self.cur_row: list[tuple[str, int]] = []
        self.cur_text: list[str] = []
        self.head_rows: list[list[tuple[str, int]]] = []
        self.body_rows: list[list[str]] = []

    def handle_starttag(self, tag: str, attrs) -> None:
        t = tag.lower()
        attr_map = {k.lower(): v for k, v in attrs}
        if t == "thead":
            self.in_thead = True
        elif t == "tbody":
            self.in_tbody = True
        elif t == "tr":
            self.in_tr = True
            self.cur_row = []
        elif t in ("td", "th") and self.in_tr:
            self.in_cell = True
            self.cur_text = []
            try:
                self.cur_colspan = int(attr_map.get("colspan") or 1)
            except ValueError:
                self.cur_colspan = 1

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "thead":
            self.in_thead = False
        elif t == "tbody":
            self.in_tbody = False
        elif t in ("td", "th") and self.in_cell:
            txt = " ".join("".join(self.cur_text).split())
            self.cur_row.append((txt, self.cur_colspan))
            self.in_cell = False
        elif t == "tr" and self.in_tr:
            if self.cur_row:
                if self.in_thead:
                    self.head_rows.append(self.cur_row)
                elif self.in_tbody:
                    self.body_rows.append([txt for txt, _ in self.cur_row])
            self.in_tr = False

    def handle_data(self, data: str) -> None:
        if self.in_cell:
            self.cur_text.append(data)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _parse_numeric(raw: str) -> tuple[float | None, bool]:
    """Return (value, is_invalid_token)."""
    cleaned = raw.replace(",", "").strip()
    if cleaned in ("", "-", "--", "NA", "N/A", "null", "None"):
        return None, False
    try:
        val = float(cleaned)
    except ValueError:
        return None, True
    if not np.isfinite(val):
        return None, True
    return val, False


def normalize_agri_year(raw_year: str) -> tuple[str, int, int]:
    """Normalize '1997 - 1998' or '1997-98' -> ('1997-98', 1997, 1998)."""
    s = raw_year.replace(" ", "").strip()
    parts = s.split("-")
    if len(parts) != 2 or not parts[0].isdigit() or not parts[1].isdigit():
        raise ValueError(f"Invalid agricultural year format: {raw_year!r}")
    y_start = int(parts[0])
    y_end = int(parts[1]) if len(parts[1]) == 4 else (y_start // 100) * 100 + int(parts[1])
    if y_end == y_start - 99:  # handle 1999-00 -> 2000
        y_end = y_start + 1
    if y_end != y_start + 1:
        # Handle 1999-00 case if two-digit rolled over century
        if len(parts[1]) == 2 and parts[1] == "00" and (y_start + 1) % 100 == 0:
            y_end = y_start + 1
        else:
            raise ValueError(f"Unexpected agricultural year span: {raw_year!r} ({y_start}..{y_end})")
    norm = f"{y_start}-{str(y_end)[-2:]}"
    return norm, y_start, y_end


def get_district_lineage(district: str) -> dict:
    return DISTRICT_LINEAGE.get(
        district,
        {
            "history_flag": "stable_26yr",
            "parent": None,
            "effective_year_start": 1997,
            "split_regime_year": None,
        },
    )


def parse_apy_wide_html(path: Path) -> tuple[pd.DataFrame, dict]:
    """Parse DES APY HTML table preserving ALL district-year cells (complete, partial, empty)."""
    html = path.read_text(encoding="utf-8", errors="replace")
    parser = _TwoLevelTableParser()
    parser.feed(html)

    if len(parser.head_rows) < 2:
        raise ValueError(f"Expected 2-level header in {path}, found {len(parser.head_rows)} thead row(s).")

    # Row 0: S.No, State, District, then each agricultural year (colspan=3)
    year_headers: list[str] = []
    for txt, span in parser.head_rows[0][3:]:
        if txt:
            year_headers.append(txt)
            if span not in (1, 3):
                raise ValueError(f"Unexpected colspan={span} for year header {txt!r}")

    # Row 1: sub-headers (Area / Production / Yield repeating per year)
    sub_headers = [txt for txt, _ in parser.head_rows[1]]
    expected_sub_count = len(year_headers) * 3
    if len(sub_headers) != expected_sub_count:
        raise ValueError(
            f"Two-level header mismatch: {len(year_headers)} years * 3 = {expected_sub_count}, "
            f"but sub-header row has {len(sub_headers)} cells."
        )

    rows: list[dict] = []
    for row in parser.body_rows:
        if len(row) < 3 + expected_sub_count:
            raise ValueError(f"Body row truncated: expected {3 + expected_sub_count} cells, got {len(row)}.")
        state = row[1].strip()
        district_raw = row[2].strip()
        district = DISTRICT_NAME_MAP.get(district_raw, district_raw)
        lineage = get_district_lineage(district)
        history_flag = lineage["history_flag"]

        for i, yr_raw in enumerate(year_headers):
            ag_year, y_start, y_end = normalize_agri_year(yr_raw)
            base = 3 + i * 3
            a_val, a_bad = _parse_numeric(row[base])
            p_val, p_bad = _parse_numeric(row[base + 1])
            y_val, y_bad = _parse_numeric(row[base + 2])

            flags: list[str] = []
            if a_bad or p_bad or y_bad:
                flags.append("invalid_numeric")

            if a_val is None and p_val is None and y_val is None and not (a_bad or p_bad or y_bad):
                status = "empty"
                calc_yield = None
            else:
                if a_val is not None and a_val <= 0:
                    flags.append("non_positive_area")
                if p_val is not None and p_val < 0:
                    flags.append("negative_production")
                if p_val is not None and p_val == 0:
                    flags.append("zero_production")
                if y_val is not None and y_val < 0:
                    flags.append("negative_yield")

                calc_yield = (
                    round(p_val / a_val, 4)
                    if (a_val is not None and a_val > 0 and p_val is not None and p_val >= 0)
                    else None
                )
                if calc_yield is not None and y_val is not None:
                    if abs(calc_yield - y_val) > YIELD_CONSISTENCY_TOL_T_HA:
                        flags.append("yield_mismatch")

                if y_val is not None and (y_val < EXTREME_YIELD_LOW_T_HA or y_val > EXTREME_YIELD_HIGH_T_HA):
                    flags.append("extreme_yield")

                has_all = a_val is not None and p_val is not None and y_val is not None
                if not has_all:
                    status = "partial"
                elif "invalid_numeric" in flags or "non_positive_area" in flags or "negative_production" in flags:
                    status = "invalid"
                elif "extreme_yield" in flags:
                    status = "complete_extreme_yield"
                elif flags:
                    status = "complete_flagged"
                else:
                    status = "complete"

            rows.append(
                {
                    "state": state,
                    "district": district,
                    "district_raw": district_raw,
                    "agricultural_year": ag_year,
                    "year_start": y_start,
                    "year_end": y_end,
                    "crop": PROVENANCE["crop"],
                    "season": PROVENANCE["season"],
                    "area_ha": a_val,
                    "production_tonnes": p_val,
                    "reported_yield_t_ha": y_val,
                    "calculated_yield_t_ha": calc_yield,
                    "yield_diff_t_ha": (
                        round(abs(calc_yield - y_val), 4)
                        if (calc_yield is not None and y_val is not None)
                        else None
                    ),
                    "district_history_flag": history_flag,
                    "data_quality_status": status,
                    "quality_flags": "|".join(flags) if flags else "none",
                }
            )

    df = pd.DataFrame(rows)
    header_info = {
        "level0_fixed_cols": [txt for txt, _ in parser.head_rows[0][:3]],
        "year_headers_raw": year_headers,
        "sub_headers_sample": sub_headers[:6],
        "districts_in_source": int(len(parser.body_rows)),
        "years_in_source": int(len(year_headers)),
    }
    return df, header_info


def detect_duplicate_keys(df: pd.DataFrame) -> int:
    return int(df.duplicated(subset=["state", "district", "agricultural_year"]).sum())


def build_feature_regime_id(district: str, year_start: int) -> str:
    """Assign a regime ID so lag features NEVER cross an unsupported boundary split."""
    lineage = get_district_lineage(district)
    split_year = lineage.get("split_regime_year")
    if split_year is not None and year_start >= int(split_year):
        return f"{district}__post_{split_year}"
    return f"{district}__base"


def build_leakage_free_features(obs_df: pd.DataFrame) -> pd.DataFrame:
    """Build strictly past-only lag features on complete observations only.

    Rules:
    - Never uses same-year area_ha or production_tonnes.
    - Never crosses unsupported district boundary splits (grouped by feature_regime_id).
    - Consecutive-year check: missing previous year stays NaN (no silent gap skipping).
    """
    complete_mask = obs_df["data_quality_status"].isin(
        ["complete", "complete_extreme_yield", "complete_flagged"]
    )
    work = obs_df[complete_mask].copy()
    work["feature_regime_id"] = [
        build_feature_regime_id(d, int(ys))
        for d, ys in zip(work["district"], work["year_start"])
    ]
    work = work.sort_values(["feature_regime_id", "year_start"]).reset_index(drop=True)

    # Exact year-indexed lookup within each regime guarantees zero gap-jumping and zero cross-boundary leakage
    lookup: dict[tuple[str, int], float] = {
        (str(r), int(y)): float(v)
        for r, y, v in zip(work["feature_regime_id"], work["year_start"], work["reported_yield_t_ha"])
    }
    work["lag1_yield_t_ha"] = [
        lookup.get((str(r), int(y) - 1), np.nan)
        for r, y in zip(work["feature_regime_id"], work["year_start"])
    ]
    work["lag2_yield_t_ha"] = [
        lookup.get((str(r), int(y) - 2), np.nan)
        for r, y in zip(work["feature_regime_id"], work["year_start"])
    ]

    # Previous-year yield change: (t-1) - (t-2), only when both t-1 and t-2 exist consecutively
    work["previous_year_yield_change"] = np.where(
        pd.notna(work["lag1_yield_t_ha"]) & pd.notna(work["lag2_yield_t_ha"]),
        work["lag1_yield_t_ha"] - work["lag2_yield_t_ha"],
        np.nan,
    )

    # Rolling 3-year mean strictly over [t-3, t-2, t-1] within the same regime (no current year!)
    rolling_vals: list[float] = []
    hist_means: list[float] = []
    for _, g in work.groupby("feature_regime_id", sort=False):
        ys_list = g["year_start"].tolist()
        y_list = g["reported_yield_t_ha"].tolist()
        for idx, cur_yr in enumerate(ys_list):
            prior_all = y_list[:idx]
            hist_means.append(round(float(np.mean(prior_all)), 4) if prior_all else np.nan)
            prior_3yr = [y for yr, y in zip(ys_list[:idx], y_list[:idx]) if 1 <= (cur_yr - yr) <= 3]
            rolling_vals.append(round(float(np.mean(prior_3yr)), 4) if prior_3yr else np.nan)

    work["rolling3y_mean_yield"] = rolling_vals
    work["district_historical_mean"] = hist_means

    feature_cols = [
        "state",
        "district",
        "agricultural_year",
        "year_start",
        "year_end",
        "crop",
        "season",
        "district_history_flag",
        "feature_regime_id",
        "data_quality_status",
        "quality_flags",
        "lag1_yield_t_ha",
        "lag2_yield_t_ha",
        "rolling3y_mean_yield",
        "previous_year_yield_change",
        "district_historical_mean",
        "reported_yield_t_ha",
    ]
    out = work[feature_cols].copy()
    for col in ("lag1_yield_t_ha", "lag2_yield_t_ha", "previous_year_yield_change"):
        out[col] = out[col].round(4)
    return out


def build_quality_report(obs_df: pd.DataFrame, header_info: dict, feature_df: pd.DataFrame) -> dict:
    dup_count = detect_duplicate_keys(obs_df)
    status_counts = {k: int(v) for k, v in obs_df["data_quality_status"].value_counts().sort_index().items()}
    complete_total = int(
        obs_df["data_quality_status"]
        .isin(["complete", "complete_extreme_yield", "complete_flagged"])
        .sum()
    )
    partial_total = int((obs_df["data_quality_status"] == "partial").sum())
    empty_total = int((obs_df["data_quality_status"] == "empty").sum())
    invalid_total = int((obs_df["data_quality_status"] == "invalid").sum())

    extreme_rows = obs_df[obs_df["quality_flags"].str.contains("extreme_yield", na=False)][
        ["district", "agricultural_year", "area_ha", "production_tonnes", "reported_yield_t_ha", "calculated_yield_t_ha"]
    ].to_dict(orient="records")

    partial_df = obs_df[obs_df["data_quality_status"] == "partial"][
        ["district", "agricultural_year", "area_ha", "production_tonnes", "reported_yield_t_ha", "quality_flags"]
    ].copy()
    partial_rows = [
        {k: (None if pd.isna(v) else v) for k, v in row.items()}
        for row in partial_df.to_dict(orient="records")
    ]

    zero_prod_rows = int(obs_df["quality_flags"].str.contains("zero_production", na=False).sum())
    yield_diff_vals = obs_df["yield_diff_t_ha"].dropna()
    max_yield_diff = round(float(yield_diff_vals.max()), 4) if len(yield_diff_vals) else 0.0

    lag_cols = [
        "lag1_yield_t_ha",
        "lag2_yield_t_ha",
        "rolling3y_mean_yield",
        "previous_year_yield_change",
        "district_historical_mean",
    ]
    feature_availability = {
        c: {
            "non_null": int(feature_df[c].notna().sum()),
            "null": int(feature_df[c].isna().sum()),
            "coverage_pct": round(100.0 * float(feature_df[c].notna().mean()), 2),
        }
        for c in lag_cols
    }

    district_coverage = []
    for dist, g in obs_df.groupby("district"):
        n_comp = int(g["data_quality_status"].isin(["complete", "complete_extreme_yield", "complete_flagged"]).sum())
        n_part = int((g["data_quality_status"] == "partial").sum())
        n_empty = int((g["data_quality_status"] == "empty").sum())
        comp_years = g[g["data_quality_status"].isin(["complete", "complete_extreme_yield", "complete_flagged"])]["agricultural_year"]
        district_coverage.append(
            {
                "district": dist,
                "history_flag": str(g["district_history_flag"].iloc[0]),
                "complete_obs": n_comp,
                "partial_obs": n_part,
                "empty_obs": n_empty,
                "first_complete_year": str(comp_years.min()) if len(comp_years) else None,
                "last_complete_year": str(comp_years.max()) if len(comp_years) else None,
            }
        )

    return {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "provenance": PROVENANCE,
        "header_info": header_info,
        "reconciliation": {
            "unique_districts": int(obs_df["district"].nunique()),
            "unique_agricultural_years": int(obs_df["agricultural_year"].nunique()),
            "total_district_year_combinations": int(len(obs_df)),
            "complete_observations": complete_total,
            "partial_observations": partial_total,
            "empty_observations": empty_total,
            "invalid_observations": invalid_total,
            "duplicate_district_year_keys": dup_count,
            "status_breakdown": status_counts,
            "matches_expected_baseline": (
                int(obs_df["district"].nunique()) == 38
                and int(obs_df["agricultural_year"].nunique()) == 26
                and len(obs_df) == 988
                and complete_total == 795
                and partial_total == 4
                and empty_total == 189
                and dup_count == 0
            ),
        },
        "anomalies": {
            "zero_production_rows": zero_prod_rows,
            "max_abs_yield_diff_t_ha": max_yield_diff,
            "extreme_yield_thresholds_t_ha": {"low": EXTREME_YIELD_LOW_T_HA, "high": EXTREME_YIELD_HIGH_T_HA},
            "extreme_yield_count": len(extreme_rows),
            "extreme_yield_records": extreme_rows,
            "partial_records": partial_rows,
        },
        "feature_availability": feature_availability,
        "district_coverage": district_coverage,
        "training_ready": False,
        "training_blocker": (
            "Weather ingestion is incomplete (16/38 districts cached, 22 pending Open-Meteo daily quota reset). "
            "Do NOT train yield models until all 38 districts pass weather join validation."
        ),
    }


def build_feature_schema() -> dict:
    return {
        "schema_version": "1.0.0",
        "target": {
            "name": "reported_yield_t_ha",
            "unit": "tonnes/hectare",
            "description": "DES India reported annual rice yield (Whole Year, Tamil Nadu).",
        },
        "forbidden_same_year_predictors": [
            "area_ha",
            "production_tonnes",
            "calculated_yield_t_ha",
            "yield_diff_t_ha",
        ],
        "identifiers": [
            "state",
            "district",
            "agricultural_year",
            "year_start",
            "year_end",
            "crop",
            "season",
            "district_history_flag",
            "feature_regime_id",
        ],
        "apy_lag_features": [
            {"name": "lag1_yield_t_ha", "type": "float", "unit": "t/ha", "shift": "t-1 consecutive year within regime"},
            {"name": "lag2_yield_t_ha", "type": "float", "unit": "t/ha", "shift": "t-2 consecutive year within regime"},
            {"name": "rolling3y_mean_yield", "type": "float", "unit": "t/ha", "shift": "mean of available [t-3, t-1] within regime"},
            {"name": "previous_year_yield_change", "type": "float", "unit": "t/ha", "shift": "lag1 - lag2 within regime"},
            {"name": "district_historical_mean", "type": "float", "unit": "t/ha", "shift": "expanding mean of all strictly prior years within regime"},
        ],
        "expected_weather_features": [
            {"name": "total_rain_mm", "type": "float", "unit": "mm"},
            {"name": "mean_temp_c", "type": "float", "unit": "°C"},
            {"name": "max_temp_p95_c", "type": "float", "unit": "°C"},
            {"name": "min_temp_mean_c", "type": "float", "unit": "°C"},
            {"name": "total_et0_mm", "type": "float", "unit": "mm"},
            {"name": "mean_rh_pct", "type": "float", "unit": "%"},
            {"name": "hot_days_gt_35c", "type": "int", "unit": "days"},
            {"name": "rainy_days", "type": "int", "unit": "days"},
        ],
    }


def main() -> int:
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    obs_df, header_info = parse_apy_wide_html(RAW_APY_PATH)
    feature_df = build_leakage_free_features(obs_df)
    quality_report = build_quality_report(obs_df, header_info, feature_df)
    feature_schema = build_feature_schema()

    # Build district history reference
    district_history = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "normalization_map": DISTRICT_NAME_MAP,
        "policy": (
            "Historical districts are NEVER silently merged. Child districts created by post-2019/2020 splits "
            "remain separate entities; parent districts reset feature_regime_id after the split year so "
            "lag features never cross unsupported boundary changes."
        ),
        "districts": {
            dist: get_district_lineage(dist)
            for dist in sorted(obs_df["district"].unique())
        },
    }

    metadata = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "input_file": str(RAW_APY_PATH.relative_to(REPO_ROOT)).replace("\\", "/"),
        "input_sha256": _sha256_file(RAW_APY_PATH),
        "input_size_bytes": RAW_APY_PATH.stat().st_size,
        "provenance": PROVENANCE,
        "outputs": {
            "apy_observations": "Data/datasets/yield/processed/apy_observations.csv",
            "apy_quality_report": "Data/datasets/yield/processed/apy_quality_report.json",
            "district_history": "Data/datasets/yield/processed/district_history.json",
            "apy_feature_dataset": "Data/datasets/yield/processed/apy_feature_dataset.csv",
            "feature_schema": "Data/datasets/yield/processed/feature_schema.json",
            "preprocessing_metadata": "Data/datasets/yield/processed/preprocessing_metadata.json",
        },
        "row_counts": {
            "apy_observations": int(len(obs_df)),
            "apy_feature_dataset": int(len(feature_df)),
        },
        "weather_integration_status": "pending_38_district_weather_cache",
        "training_ready": False,
    }

    obs_df.to_csv(PROCESSED_DIR / "apy_observations.csv", index=False)
    feature_df.to_csv(PROCESSED_DIR / "apy_feature_dataset.csv", index=False)
    (PROCESSED_DIR / "apy_quality_report.json").write_text(json.dumps(quality_report, indent=2), encoding="utf-8")
    (PROCESSED_DIR / "district_history.json").write_text(json.dumps(district_history, indent=2), encoding="utf-8")
    (PROCESSED_DIR / "feature_schema.json").write_text(json.dumps(feature_schema, indent=2), encoding="utf-8")
    (PROCESSED_DIR / "preprocessing_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    print(json.dumps(quality_report["reconciliation"], indent=2))
    print(f"Feature dataset rows: {len(feature_df)}")
    print(f"Training ready: {quality_report['training_ready']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
