"""
AgriFlux Phase 5 — Tamil Nadu Rice Yield Dataset Preparation
------------------------------------------------------------
1. Unpivots the wide HTML DES APY table into clean long format.
2. Normalizes district names and flags boundary changes / outliers (never deletes outliers).
3. Fetches & caches Open-Meteo historical weather for all 38 Tamil Nadu district centroids
   covering agricultural years 1997-98 through 2022-23 (June Y to May Y+1).
4. Builds strictly leakage-free historical lag features (prior years only).
5. Produces chronological train / val / test splits and preprocessing_report.json.
"""
from __future__ import annotations

import argparse
import email.utils
import json
import os
import random
import re
import sys
import time
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

import httpx
import numpy as np
import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[3]
RAW_APY_PATH = REPO_ROOT / "Data" / "datasets" / "yield" / "raw" / "apy_query_report.xls"
WEATHER_CACHE_DIR = REPO_ROOT / "Data" / "datasets" / "yield" / "weather_cache"
OUTPUT_DIR = REPO_ROOT / "Backend" / "ml" / "artifacts" / "yield_data"

OPEN_METEO_ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
WEATHER_START_DATE = "1997-06-01"
WEATHER_END_DATE = "2023-05-31"
EXPECTED_DATES = pd.date_range(WEATHER_START_DATE, WEATHER_END_DATE, freq="D")
EXPECTED_DATE_SET = set(EXPECTED_DATES)
EXPECTED_WEATHER_DAYS = len(EXPECTED_DATES)  # 9,496
REQUIRED_WEATHER_VARS = [
    "temperature_2m_mean",
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_sum",
    "et0_fao_evapotranspiration",
    "relative_humidity_2m_mean",
]
COORD_TOLERANCE_DEG = 0.35
MAX_RETRY_AFTER_S = 120.0
MAX_TRANSIENT_RETRIES = 3
REQUEST_TIMEOUT_S = 180.0
FREE_TIER_MINUTE_WEIGHTED_CALLS = 600
FREE_TIER_HOUR_WEIGHTED_CALLS = 5_000
FREE_TIER_DAILY_WEIGHTED_CALLS = 10_000
DEFAULT_RESERVE_MINUTE = 0
DEFAULT_RESERVE_HOUR = 250
DEFAULT_RESERVE_DAY = 500
NUM_DATE_CHUNKS = 2
CHUNK_SPACING_S = 61.0
CHUNK_CACHE_SUBDIR = ".chunks"
BATCH_SPACING_S = 61.0
MANIFEST_FILENAME = "progress_manifest.json"

# Approximate Tamil Nadu district headquarters / centroids (lat, lon)
DISTRICT_COORDS: dict[str, tuple[float, float]] = {
    "Ariyalur": (11.1401, 79.0786),
    "Chengalpattu": (12.6819, 79.9888),
    "Chennai": (13.0827, 80.2707),
    "Coimbatore": (11.0168, 76.9558),
    "Cuddalore": (11.7480, 79.7714),
    "Dharmapuri": (12.1211, 78.1582),
    "Dindigul": (10.3673, 77.9803),
    "Erode": (11.3410, 77.7172),
    "Kallakurichi": (11.7384, 78.9639),
    "Kanchipuram": (12.8342, 79.7036),
    "Kanniyakumari": (8.0883, 77.5385),
    "Karur": (10.9601, 78.0766),
    "Krishnagiri": (12.5186, 78.2137),
    "Madurai": (9.9252, 78.1198),
    "Mayiladuthurai": (11.1025, 79.6550),
    "Nagapattinam": (10.7672, 79.8449),
    "Namakkal": (11.2189, 78.1674),
    "Perambalur": (11.2342, 78.8820),
    "Pudukkottai": (10.3833, 78.8001),
    "Ramanathapuram": (9.3639, 78.8395),
    "Ranipet": (12.9229, 79.3330),
    "Salem": (11.6643, 78.1460),
    "Sivaganga": (9.8433, 78.4809),
    "Tenkasi": (8.9594, 77.3161),
    "Thanjavur": (10.7870, 79.1378),
    "The Nilgiris": (11.4102, 76.6950),
    "Theni": (10.0104, 77.4768),
    "Thiruvallur": (13.1438, 79.9089),
    "Thiruvarur": (10.7725, 79.6365),
    "Thoothukudi": (8.7642, 78.1348),
    "Tiruchirappalli": (10.7905, 78.7047),
    "Tirunelveli": (8.7139, 77.7567),
    "Tirupathur": (12.4950, 78.5678),
    "Tiruppur": (11.1085, 77.3411),
    "Tiruvannamalai": (12.2253, 79.0747),
    "Vellore": (12.9165, 79.1325),
    "Villupuram": (11.9401, 79.4861),
    "Virudhunagar": (9.5680, 77.9624),
}

DISTRICT_NAME_MAP = {
    "The nilgiris": "The Nilgiris",
    "Thenkasi": "Tenkasi",
}

SPLIT_NEW_DISTRICTS = {
    "Chengalpattu",
    "Kallakurichi",
    "Mayiladuthurai",
    "Ranipet",
    "Tenkasi",
    "Tirupathur",
}
SPLIT_PARENT_DISTRICTS = {
    "Kanchipuram",
    "Villupuram",
    "Nagapattinam",
    "Vellore",
    "Tirunelveli",
}


class _TableParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.in_thead = False
        self.in_tbody = False
        self.in_tr = False
        self.in_cell = False
        self.cur_row: list[str] = []
        self.cur_text: list[str] = []
        self.head_rows: list[list[str]] = []
        self.body_rows: list[list[str]] = []

    def handle_starttag(self, tag: str, attrs) -> None:
        t = tag.lower()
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

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "thead":
            self.in_thead = False
        elif t == "tbody":
            self.in_tbody = False
        elif t in ("td", "th") and self.in_cell:
            self.cur_row.append(" ".join("".join(self.cur_text).split()))
            self.in_cell = False
        elif t == "tr" and self.in_tr:
            if self.cur_row:
                if self.in_thead:
                    self.head_rows.append(self.cur_row)
                elif self.in_tbody:
                    self.body_rows.append(self.cur_row)
            self.in_tr = False

    def handle_data(self, data: str) -> None:
        if self.in_cell:
            self.cur_text.append(data)


def _to_float(s: str) -> float | None:
    cleaned = s.replace(",", "").strip()
    if cleaned in ("", "-", "--", "NA", "N/A"):
        return None
    return float(cleaned)


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")


def parse_apy_wide_html(path: Path) -> tuple[pd.DataFrame, dict]:
    html = path.read_text(encoding="utf-8", errors="replace")
    parser = _TableParser()
    parser.feed(html)
    years = parser.head_rows[0][3:]

    rows: list[dict] = []
    empty_dropped = 0
    for row in parser.body_rows:
        state = row[1].strip()
        raw_dist = row[2].strip()
        dist = DISTRICT_NAME_MAP.get(raw_dist, raw_dist)

        if dist in SPLIT_NEW_DISTRICTS:
            b_flag = "split_new_post_2019"
        elif dist in SPLIT_PARENT_DISTRICTS:
            b_flag = "split_parent_post_2019"
        elif dist in ("Ariyalur", "Tiruppur"):
            b_flag = "formed_2009"
        elif dist == "Krishnagiri":
            b_flag = "formed_2004"
        elif dist == "Chennai":
            b_flag = "urban_minimal"
        else:
            b_flag = "stable_26yr"

        for i, yr in enumerate(years):
            base = 3 + i * 3
            a = _to_float(row[base])
            pr = _to_float(row[base + 1])
            y = _to_float(row[base + 2])
            if a is None and pr is None and y is None:
                empty_dropped += 1
                continue
            year_start = int(yr.split("-")[0].strip())
            is_complete = a is not None and pr is not None and y is not None and a > 0
            yield_calc = round(pr / a, 4) if (a is not None and pr is not None and a > 0) else None
            is_outlier = bool(is_complete and (y < 0.5 or y > 6.5))  # type: ignore[operator]
            rows.append(
                {
                    "state": state,
                    "district_raw": raw_dist,
                    "district": dist,
                    "crop": "Rice",
                    "season": "Whole Year",
                    "agricultural_year": yr,
                    "year_start": year_start,
                    "area_ha": a,
                    "production_tonnes": pr,
                    "yield_reported_t_ha": y,
                    "yield_calc_t_ha": yield_calc,
                    "is_complete": is_complete,
                    "is_outlier": is_outlier,
                    "boundary_flag": b_flag,
                }
            )

    df = pd.DataFrame(rows)
    stats = {
        "total_grid_cells": len(parser.body_rows) * len(years),
        "empty_cells_omitted": empty_dropped,
        "non_empty_rows": len(df),
        "complete_rows": int(df["is_complete"].sum()),
        "partial_rows": int((~df["is_complete"]).sum()),
        "outlier_rows_flagged": int(df["is_outlier"].sum()),
        "unique_districts": int(df["district"].nunique()),
        "years": years,
    }
    return df, stats


class QuotaExhaustedError(RuntimeError):
    """Raised when Open-Meteo returns HTTP 429 exceeding safe retry limits."""

    def __init__(self, message: str, retry_after_s: float | None, batch: list[str]) -> None:
        super().__init__(message)
        self.retry_after_s = retry_after_s
        self.batch = batch


class BudgetExceededError(RuntimeError):
    """Raised before issuing an HTTP request if rolling quota budgets are insufficient."""

    def __init__(
        self,
        message: str,
        *,
        window: str,
        cost: int,
        remaining: int,
        effective_limit: int,
        next_eligible_utc: str | None,
    ) -> None:
        super().__init__(message)
        self.window = window
        self.cost = cost
        self.remaining = remaining
        self.effective_limit = effective_limit
        self.next_eligible_utc = next_eligible_utc


class QuotaLedger:
    """Rolling weighted API quota tracker for Open-Meteo minute/hour/day limits."""

    WINDOWS = (
        ("minute", 60.0),
        ("hour", 3600.0),
        ("day", 86400.0),
    )

    def __init__(
        self,
        events: list[dict] | None = None,
        *,
        limit_minute: int = FREE_TIER_MINUTE_WEIGHTED_CALLS,
        limit_hour: int = FREE_TIER_HOUR_WEIGHTED_CALLS,
        limit_day: int = FREE_TIER_DAILY_WEIGHTED_CALLS,
        reserve_minute: int = DEFAULT_RESERVE_MINUTE,
        reserve_hour: int = DEFAULT_RESERVE_HOUR,
        reserve_day: int = DEFAULT_RESERVE_DAY,
    ) -> None:
        self.events: list[dict] = list(events or [])
        self.limits = {"minute": limit_minute, "hour": limit_hour, "day": limit_day}
        self.reserves = {"minute": reserve_minute, "hour": reserve_hour, "day": reserve_day}

    @classmethod
    def from_manifest(
        cls,
        manifest_path: Path,
        *,
        reserve_minute: int = DEFAULT_RESERVE_MINUTE,
        reserve_hour: int = DEFAULT_RESERVE_HOUR,
        reserve_day: int = DEFAULT_RESERVE_DAY,
    ) -> "QuotaLedger":
        events: list[dict] = []
        if manifest_path.exists():
            try:
                data = json.loads(manifest_path.read_text(encoding="utf-8"))
                raw = data.get("quota_usage", {}).get("events", [])
                if isinstance(raw, list):
                    events = raw
            except Exception:
                events = []
        return cls(
            events=events,
            limit_minute=FREE_TIER_MINUTE_WEIGHTED_CALLS,
            limit_hour=FREE_TIER_HOUR_WEIGHTED_CALLS,
            limit_day=FREE_TIER_DAILY_WEIGHTED_CALLS,
            reserve_minute=reserve_minute,
            reserve_hour=reserve_hour,
            reserve_day=reserve_day,
        )

    @staticmethod
    def _parse_ts(ts_utc: str) -> float:
        dt = datetime.fromisoformat(ts_utc.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()

    def effective_limit(self, window: str) -> int:
        return max(0, self.limits[window] - self.reserves[window])

    def prune(self, now_ts: float) -> None:
        cutoff = now_ts - 86400.0
        kept: list[dict] = []
        for ev in self.events:
            try:
                if self._parse_ts(ev["ts_utc"]) > cutoff:
                    kept.append(ev)
            except Exception:
                continue
        self.events = kept

    def snapshot(self, now_ts: float | None = None) -> dict:
        now = time.time() if now_ts is None else now_ts
        self.prune(now)
        windows_out: dict[str, dict] = {}
        for name, duration in self.WINDOWS:
            cutoff = now - duration
            used = sum(
                int(ev.get("weighted_calls", 0))
                for ev in self.events
                if self._parse_ts(ev["ts_utc"]) > cutoff
            )
            eff = self.effective_limit(name)
            windows_out[name] = {
                "limit": self.limits[name],
                "reserve": self.reserves[name],
                "effective_limit": eff,
                "used": used,
                "remaining": max(0, eff - used),
            }
        return {
            "windows": windows_out,
            "events": self.events,
        }

    def check_budget(
        self,
        cost: int,
        now_ts: float | None = None,
    ) -> tuple[bool, str | None, int, int, str | None]:
        """Return (allowed, blocking_window, remaining, effective_limit, next_eligible_utc)."""
        now = time.time() if now_ts is None else now_ts
        self.prune(now)
        worst_wait = 0.0
        blocking_window: str | None = None
        blocking_remaining = 0
        blocking_eff = 0
        impossible = False

        for name, duration in self.WINDOWS:
            eff = self.effective_limit(name)
            cutoff = now - duration
            in_win = sorted(
                (
                    (self._parse_ts(ev["ts_utc"]), int(ev.get("weighted_calls", 0)))
                    for ev in self.events
                    if self._parse_ts(ev["ts_utc"]) > cutoff
                ),
                key=lambda x: x[0],
            )
            used = sum(w for _, w in in_win)
            remaining = max(0, eff - used)

            if cost > eff:
                # Even an empty window cannot fit this single request.
                return False, name, remaining, eff, None

            if used + cost > eff:
                needed_to_free = (used + cost) - eff
                freed = 0
                eligible_ts = now + duration
                for ev_ts, w in in_win:
                    freed += w
                    if freed >= needed_to_free:
                        eligible_ts = ev_ts + duration
                        break
                wait_s = max(0.0, eligible_ts - now)
                if blocking_window is None or wait_s > worst_wait:
                    worst_wait = wait_s
                    blocking_window = name
                    blocking_remaining = remaining
                    blocking_eff = eff

        if blocking_window is not None and not impossible:
            next_iso = datetime.fromtimestamp(now + worst_wait, tz=timezone.utc).isoformat()
            return False, blocking_window, blocking_remaining, blocking_eff, next_iso

        return True, None, 0, 0, None

    def ensure_budget(self, cost: int, districts: list[str], now_ts: float | None = None) -> None:
        allowed, window, remaining, eff, next_utc = self.check_budget(cost, now_ts=now_ts)
        if not allowed:
            if next_utc is None:
                detail = (
                    f"Single request for {districts} (est. {cost} weighted calls) exceeds "
                    f"effective {window} budget ({eff}) even when empty."
                )
            else:
                detail = (
                    f"Insufficient {window} quota for {districts}: est. {cost} weighted calls, "
                    f"{remaining}/{eff} remaining. Next eligible window: {next_utc}."
                )
            raise BudgetExceededError(
                detail,
                window=window or "unknown",
                cost=cost,
                remaining=remaining,
                effective_limit=eff,
                next_eligible_utc=next_utc,
            )

    def record(
        self,
        weighted_calls: int,
        districts: list[str],
        *,
        status: str,
        now_ts: float | None = None,
    ) -> dict:
        now = time.time() if now_ts is None else now_ts
        self.prune(now)
        ev = {
            "ts_utc": datetime.fromtimestamp(now, tz=timezone.utc).isoformat(),
            "weighted_calls": int(weighted_calls),
            "districts": list(districts),
            "status": status,
        }
        self.events.append(ev)
        return ev


class WeatherValidationError(RuntimeError):
    """Raised when a multi-location Open-Meteo response fails validation."""


def estimate_weighted_calls(
    num_locations: int,
    num_days: int = EXPECTED_WEATHER_DAYS,
    num_vars: int = len(REQUIRED_WEATHER_VARS),
) -> int:
    """Open-Meteo weighted API call formula: loc * max(1, vars/10) * max(1, days/14)."""
    if num_locations <= 0:
        return 0
    return int(round(num_locations * max(1.0, num_vars / 10.0) * max(1.0, num_days / 14.0)))


def parse_retry_after(header_value: str | None) -> float | None:
    """Parse HTTP Retry-After header as seconds (supports delta-seconds or HTTP-date)."""
    if not header_value:
        return None
    raw = header_value.strip()
    try:
        return max(0.0, float(raw))
    except ValueError:
        pass
    try:
        dt = email.utils.parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return max(0.0, (dt - datetime.now(timezone.utc)).total_seconds())
    except Exception:
        return None


def atomic_write_json(path: Path, payload: dict) -> None:
    """Write JSON atomically via a sibling .tmp file and os.replace()."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    try:
        with tmp_path.open("w", encoding="utf-8") as fh:
            json.dump(payload, fh)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise


def build_date_chunks(
    start_date: str = WEATHER_START_DATE,
    end_date: str = WEATHER_END_DATE,
    num_chunks: int = NUM_DATE_CHUNKS,
) -> list[tuple[str, str, int]]:
    """Split [start_date, end_date] inclusively into contiguous, non-overlapping chunks.

    Returns list of (chunk_start_iso, chunk_end_iso, day_count).
    """
    if num_chunks < 1:
        raise ValueError("num_chunks must be >= 1")
    all_dates = pd.date_range(start_date, end_date, freq="D")
    total = len(all_dates)
    if total < num_chunks:
        raise ValueError(f"Date range ({total} days) shorter than num_chunks ({num_chunks})")
    base, rem = divmod(total, num_chunks)
    chunks: list[tuple[str, str, int]] = []
    idx = 0
    for i in range(num_chunks):
        size = base + (1 if i < rem else 0)
        sub = all_dates[idx : idx + size]
        chunks.append((sub[0].strftime("%Y-%m-%d"), sub[-1].strftime("%Y-%m-%d"), int(size)))
        idx += size
    return chunks


def chunk_cache_path(
    district: str,
    chunk_index: int,
    chunk_start: str,
    chunk_end: str,
    cache_dir: Path = WEATHER_CACHE_DIR,
) -> Path:
    return cache_dir / CHUNK_CACHE_SUBDIR / f"{_slug(district)}_chunk{chunk_index}_{chunk_start}_{chunk_end}.json"


def validate_district_payload(
    district: str,
    req_lat: float,
    req_lon: float,
    payload: object,
    *,
    expected_start: str = WEATHER_START_DATE,
    expected_end: str = WEATHER_END_DATE,
) -> list[str]:
    """Return a list of validation error strings (empty list means valid)."""
    issues: list[str] = []
    if not isinstance(payload, dict):
        return [f"{district}: expected dict payload, got {type(payload).__name__}"]

    resp_lat = payload.get("latitude")
    resp_lon = payload.get("longitude")
    if not isinstance(resp_lat, (int, float)) or not isinstance(resp_lon, (int, float)):
        issues.append(f"{district}: missing or non-numeric latitude/longitude")
    else:
        lat_diff = abs(float(resp_lat) - req_lat)
        lon_diff = abs(float(resp_lon) - req_lon)
        if lat_diff > COORD_TOLERANCE_DEG or lon_diff > COORD_TOLERANCE_DEG:
            issues.append(
                f"{district}: coord mismatch (req=({req_lat},{req_lon}), "
                f"got=({resp_lat},{resp_lon}), diff=({lat_diff:.4f},{lon_diff:.4f}) > {COORD_TOLERANCE_DEG})"
            )

    daily = payload.get("daily")
    if not isinstance(daily, dict):
        issues.append(f"{district}: missing 'daily' object")
        return issues

    times = daily.get("time")
    if not isinstance(times, list) or not times:
        issues.append(f"{district}: missing or empty daily.time")
        return issues

    ts = pd.to_datetime(times, errors="coerce")
    if ts.isna().any():
        issues.append(f"{district}: unparseable dates in daily.time")
        return issues

    dup_dates = int(ts.duplicated().sum())
    if dup_dates > 0:
        issues.append(f"{district}: duplicate_dates={dup_dates}")

    if expected_start == WEATHER_START_DATE and expected_end == WEATHER_END_DATE:
        exp_set = EXPECTED_DATE_SET
        exp_count = EXPECTED_WEATHER_DAYS
    else:
        exp_dates = pd.date_range(expected_start, expected_end, freq="D")
        exp_set = set(exp_dates)
        exp_count = len(exp_dates)

    ts_set = set(ts)
    missing_dates = exp_set - ts_set
    extra_dates = ts_set - exp_set
    if missing_dates:
        issues.append(f"{district}: missing_dates={len(missing_dates)}")
    if extra_dates:
        issues.append(f"{district}: extra_dates={len(extra_dates)}")
    if len(times) != exp_count:
        issues.append(f"{district}: row_count={len(times)} expected={exp_count}")

    for var in REQUIRED_WEATHER_VARS:
        if var not in daily:
            issues.append(f"{district}: missing_var={var}")
            continue
        arr = daily[var]
        if not isinstance(arr, list) or len(arr) != len(times):
            issues.append(f"{district}: length_mismatch:{var}")
            continue
        null_count = sum(1 for v in arr if v is None)
        if null_count > 0:
            issues.append(f"{district}: null_values:{var}={null_count}")

    return issues


def validate_chunk_payload(
    district: str,
    chunk_start: str,
    chunk_end: str,
    payload: object,
) -> list[str]:
    req_lat, req_lon = DISTRICT_COORDS[district]
    return validate_district_payload(
        district,
        req_lat,
        req_lon,
        payload,
        expected_start=chunk_start,
        expected_end=chunk_end,
    )


def merge_district_chunks(district: str, chunk_payloads: list[dict]) -> dict:
    """Merge validated chronological chunks for a single district and verify full integrity."""
    if not chunk_payloads:
        raise WeatherValidationError(f"{district}: no chunk payloads to merge.")

    req_lat, req_lon = DISTRICT_COORDS[district]
    base = chunk_payloads[0]
    ref_lat = float(base["latitude"])
    ref_lon = float(base["longitude"])

    # Ensure every chunk maps to the same district grid cell
    for idx, cp in enumerate(chunk_payloads, 1):
        lat_diff = abs(float(cp.get("latitude", 999)) - ref_lat)
        lon_diff = abs(float(cp.get("longitude", 999)) - ref_lon)
        if lat_diff > 0.05 or lon_diff > 0.05:
            raise WeatherValidationError(
                f"{district}: chunk {idx} coordinate mismatch vs chunk 1 "
                f"(ref=({ref_lat},{ref_lon}), got=({cp.get('latitude')},{cp.get('longitude')}))"
            )

    rows_by_date: dict[str, dict[str, object]] = {}
    for idx, cp in enumerate(chunk_payloads, 1):
        daily = cp.get("daily", {})
        times = daily.get("time", [])
        for pos, dt in enumerate(times):
            if dt in rows_by_date:
                raise WeatherValidationError(f"{district}: duplicate date '{dt}' detected across chunk {idx}.")
            rows_by_date[dt] = {var: daily[var][pos] for var in REQUIRED_WEATHER_VARS}

    sorted_dates = sorted(rows_by_date.keys())
    merged_daily: dict[str, list] = {"time": sorted_dates}
    for var in REQUIRED_WEATHER_VARS:
        merged_daily[var] = [rows_by_date[dt][var] for dt in sorted_dates]

    merged = {
        "latitude": base.get("latitude"),
        "longitude": base.get("longitude"),
        "generationtime_ms": round(
            sum(float(cp.get("generationtime_ms", 0.0)) for cp in chunk_payloads), 3
        ),
        "utc_offset_seconds": base.get("utc_offset_seconds", 19800),
        "timezone": base.get("timezone", "Asia/Kolkata"),
        "timezone_abbreviation": base.get("timezone_abbreviation", "GMT+5:30"),
        "elevation": base.get("elevation"),
        "daily_units": base.get("daily_units", {}),
        "daily": merged_daily,
    }

    issues = validate_district_payload(district, req_lat, req_lon, merged)
    if issues:
        raise WeatherValidationError(f"{district}: merged payload validation failed: {issues}")
    return merged


def district_cache_path(district: str, cache_dir: Path = WEATHER_CACHE_DIR) -> Path:
    return cache_dir / f"{_slug(district)}_1997_2023.json"


def audit_weather_cache(
    cache_dir: Path = WEATHER_CACHE_DIR,
    previous_status: str | None = None,
) -> dict:
    """Read-only audit of all district weather cache files. Never deletes or modifies caches."""
    entries: list[dict] = []
    valid_count = 0
    invalid_count = 0
    missing_count = 0

    for district, (req_lat, req_lon) in sorted(DISTRICT_COORDS.items()):
        fpath = district_cache_path(district, cache_dir)
        if not fpath.exists():
            missing_count += 1
            entries.append(
                {
                    "district": district,
                    "slug": _slug(district),
                    "cache_file": fpath.name,
                    "requested_lat": req_lat,
                    "requested_lon": req_lon,
                    "status": "missing",
                }
            )
            continue

        try:
            payload = json.loads(fpath.read_text(encoding="utf-8"))
        except Exception as exc:
            invalid_count += 1
            entries.append(
                {
                    "district": district,
                    "slug": _slug(district),
                    "cache_file": fpath.name,
                    "file_size_bytes": fpath.stat().st_size,
                    "requested_lat": req_lat,
                    "requested_lon": req_lon,
                    "status": "corrupt",
                    "issues": [f"read_error:{exc}"],
                }
            )
            continue

        issues = validate_district_payload(district, req_lat, req_lon, payload)
        daily = payload.get("daily", {}) if isinstance(payload, dict) else {}
        times = daily.get("time", []) if isinstance(daily, dict) else []
        resp_lat = payload.get("latitude") if isinstance(payload, dict) else None
        resp_lon = payload.get("longitude") if isinstance(payload, dict) else None
        lat_diff = round(abs(resp_lat - req_lat), 4) if isinstance(resp_lat, (int, float)) else None
        lon_diff = round(abs(resp_lon - req_lon), 4) if isinstance(resp_lon, (int, float)) else None
        null_counts = {
            v: sum(1 for x in daily.get(v, []) if x is None)
            for v in REQUIRED_WEATHER_VARS
            if isinstance(daily, dict) and v in daily
        }

        if not issues:
            valid_count += 1
            status = "valid"
        else:
            invalid_count += 1
            status = "invalid"

        entries.append(
            {
                "district": district,
                "slug": _slug(district),
                "cache_file": fpath.name,
                "file_size_bytes": fpath.stat().st_size,
                "requested_lat": req_lat,
                "requested_lon": req_lon,
                "returned_lat": resp_lat,
                "returned_lon": resp_lon,
                "lat_diff_deg": lat_diff,
                "lon_diff_deg": lon_diff,
                "elevation_m": payload.get("elevation") if isinstance(payload, dict) else None,
                "timezone": payload.get("timezone") if isinstance(payload, dict) else None,
                "start_date": times[0] if times else None,
                "end_date": times[-1] if times else None,
                "row_count": len(times),
                "expected_row_count": EXPECTED_WEATHER_DAYS,
                "null_counts": null_counts,
                "total_null_values": sum(null_counts.values()),
                "daily_units": payload.get("daily_units", {}) if isinstance(payload, dict) else {},
                "issues": issues,
                "status": status,
            }
        )

    known_files = {district_cache_path(d, cache_dir).name for d in DISTRICT_COORDS}
    extra_files = (
        sorted(
            p.name
            for p in cache_dir.iterdir()
            if p.name not in known_files
            and p.name != MANIFEST_FILENAME
            and p.name != CHUNK_CACHE_SUBDIR
            and not p.name.endswith(".tmp")
        )
        if cache_dir.exists()
        else []
    )

    chunks = build_date_chunks()
    chunk_progress: dict[str, dict] = {}
    for entry in entries:
        if entry["status"] != "missing":
            continue
        dist = entry["district"]
        done_chunks = []
        pending_chunks = []
        for c_idx, (c_start, c_end, c_days) in enumerate(chunks, 1):
            c_path = chunk_cache_path(dist, c_idx, c_start, c_end, cache_dir)
            if c_path.exists():
                try:
                    cp = json.loads(c_path.read_text(encoding="utf-8"))
                    if not validate_chunk_payload(dist, c_start, c_end, cp):
                        done_chunks.append(c_idx)
                        continue
                except Exception:
                    pass
            pending_chunks.append(c_idx)
        if done_chunks:
            chunk_progress[dist] = {"completed_chunks": done_chunks, "pending_chunks": pending_chunks}

    return {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "source_api": OPEN_METEO_ARCHIVE_URL,
        "date_range": {
            "start_date": WEATHER_START_DATE,
            "end_date": WEATHER_END_DATE,
            "expected_days": EXPECTED_WEATHER_DAYS,
        },
        "date_chunks": [
            {
                "chunk_index": i + 1,
                "start_date": cs,
                "end_date": ce,
                "days": cd,
                "estimated_weighted_calls_per_district": estimate_weighted_calls(1, num_days=cd),
            }
            for i, (cs, ce, cd) in enumerate(chunks)
        ],
        "required_variables": REQUIRED_WEATHER_VARS,
        "coord_tolerance_deg": COORD_TOLERANCE_DEG,
        "estimated_weighted_calls_per_district": estimate_weighted_calls(1),
        "previous_task_status": previous_status,
        "summary": {
            "total_districts": len(DISTRICT_COORDS),
            "valid_cached": valid_count,
            "invalid_or_corrupt": invalid_count,
            "missing": missing_count,
            "unexpected_files": extra_files,
        },
        "chunk_progress": chunk_progress,
        "districts": entries,
    }


def save_progress_manifest(manifest: dict, cache_dir: Path = WEATHER_CACHE_DIR) -> Path:
    path = cache_dir / MANIFEST_FILENAME
    atomic_write_json(path, manifest)
    return path


def plan_batches(missing_districts: list[str], batch_size: int, max_districts: int) -> list[list[str]]:
    selected = missing_districts[:max_districts] if max_districts >= 0 else missing_districts
    return [selected[i : i + batch_size] for i in range(0, len(selected), batch_size)]


def parse_and_validate_batch_response(
    districts: list[str],
    raw_json: object,
    *,
    expected_start: str = WEATHER_START_DATE,
    expected_end: str = WEATHER_END_DATE,
) -> list[tuple[str, dict]]:
    """Map an Open-Meteo single- or multi-location JSON response to exact districts and validate."""
    if not districts:
        raise WeatherValidationError("Cannot parse response for empty district batch.")

    if len(districts) == 1:
        if not isinstance(raw_json, dict):
            raise WeatherValidationError(
                f"Expected JSON object for single-location batch {districts}, got {type(raw_json).__name__}"
            )
        items = [raw_json]
    else:
        if not isinstance(raw_json, list):
            raise WeatherValidationError(
                f"Expected JSON array for multi-location batch of {len(districts)} districts, "
                f"got {type(raw_json).__name__}"
            )
        if len(raw_json) != len(districts):
            raise WeatherValidationError(
                f"Response array length mismatch: requested {len(districts)} districts ({districts}), "
                f"received {len(raw_json)} items."
            )
        items = raw_json

    validated: list[tuple[str, dict]] = []
    errors: list[str] = []
    for district, payload in zip(districts, items):
        req_lat, req_lon = DISTRICT_COORDS[district]
        issues = validate_district_payload(
            district,
            req_lat,
            req_lon,
            payload,
            expected_start=expected_start,
            expected_end=expected_end,
        )
        if issues:
            errors.extend(issues)
        else:
            validated.append((district, payload))

    if errors:
        raise WeatherValidationError("Batch validation failed:\n  - " + "\n  - ".join(errors))

    return validated


def fetch_weather_batch(
    districts: list[str],
    client: httpx.Client,
    *,
    start_date: str = WEATHER_START_DATE,
    end_date: str = WEATHER_END_DATE,
    num_days: int | None = None,
    rng: random.Random | None = None,
    sleep_fn=time.sleep,
    timeout_s: float = REQUEST_TIMEOUT_S,
    max_retries: int = MAX_TRANSIENT_RETRIES,
    quota_ledger: QuotaLedger | None = None,
    now_fn=time.time,
) -> list[tuple[str, dict]]:
    """Fetch a single Open-Meteo Archive API request (1 or more locations, full or chunked date range)."""
    if not districts:
        return []
    rand = rng or random.Random(42)
    lats = ",".join(f"{DISTRICT_COORDS[d][0]:.4f}" for d in districts)
    lons = ",".join(f"{DISTRICT_COORDS[d][1]:.4f}" for d in districts)
    params = {
        "latitude": lats,
        "longitude": lons,
        "start_date": start_date,
        "end_date": end_date,
        "daily": ",".join(REQUIRED_WEATHER_VARS),
        "timezone": "Asia/Kolkata",
    }

    eff_days = (
        num_days
        if num_days is not None
        else len(pd.date_range(start_date, end_date, freq="D"))
    )
    est_calls = estimate_weighted_calls(len(districts), num_days=eff_days)
    rate_limit_retried = False
    last_err: Exception | None = None

    for attempt in range(max_retries + 1):
        # Enforce rolling minute/hour/day budgets BEFORE launching every attempt
        if quota_ledger is not None:
            quota_ledger.ensure_budget(est_calls, districts, now_ts=now_fn())

        try:
            resp = client.get(OPEN_METEO_ARCHIVE_URL, params=params, timeout=timeout_s)
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            if quota_ledger is not None:
                quota_ledger.record(est_calls, districts, status="net_error", now_ts=now_fn())
            last_err = exc
            if attempt >= max_retries:
                break
            wait_s = round((5.0 * (2**attempt)) + rand.uniform(0.0, 1.5), 2)
            print(
                f"  [net] transient error on batch {districts} ({start_date}..{end_date}) "
                f"(attempt {attempt + 1}/{max_retries + 1}): {exc}; sleeping {wait_s}s...",
                flush=True,
            )
            sleep_fn(wait_s)
            continue

        if resp.status_code == 429:
            if quota_ledger is not None:
                quota_ledger.record(est_calls, districts, status="429", now_ts=now_fn())
            retry_after = parse_retry_after(resp.headers.get("Retry-After"))
            if retry_after is None or retry_after > MAX_RETRY_AFTER_S or rate_limit_retried:
                detail = (
                    f"HTTP 429 quota exhausted on batch {districts} ({start_date}..{end_date}) "
                    f"(est. {est_calls} weighted calls, Retry-After={retry_after}s)."
                )
                raise QuotaExhaustedError(detail, retry_after_s=retry_after, batch=districts)
            rate_limit_retried = True
            wait_s = round(retry_after + rand.uniform(0.5, 2.0), 2)
            print(
                f"  [429] short Retry-After={retry_after:.1f}s on batch {districts}; "
                f"sleeping {wait_s}s (1 retry allowed)...",
                flush=True,
            )
            sleep_fn(wait_s)
            continue

        if 500 <= resp.status_code < 600:
            if quota_ledger is not None:
                quota_ledger.record(est_calls, districts, status=f"http_{resp.status_code}", now_ts=now_fn())
            last_err = RuntimeError(f"HTTP {resp.status_code} on batch {districts}")
            if attempt >= max_retries:
                break
            wait_s = round((5.0 * (2**attempt)) + rand.uniform(0.0, 1.5), 2)
            print(
                f"  [5xx] HTTP {resp.status_code} on batch {districts} "
                f"(attempt {attempt + 1}/{max_retries + 1}); sleeping {wait_s}s...",
                flush=True,
            )
            sleep_fn(wait_s)
            continue

        if quota_ledger is not None:
            quota_ledger.record(est_calls, districts, status=f"http_{resp.status_code}", now_ts=now_fn())
        resp.raise_for_status()
        return parse_and_validate_batch_response(
            districts,
            resp.json(),
            expected_start=start_date,
            expected_end=end_date,
        )

    raise RuntimeError(
        f"Failed to fetch Open-Meteo batch {districts} after {max_retries + 1} attempts: {last_err}"
    )


def aggregate_agri_year_weather(district: str, payload: dict) -> pd.DataFrame:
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
    # Indian agricultural year: June Y through May Y+1 -> year_start = Y
    wdf["year_start"] = np.where(wdf["date"].dt.month >= 6, wdf["date"].dt.year, wdf["date"].dt.year - 1)
    wdf["month"] = wdf["date"].dt.month

    records: list[dict] = []
    for ys, g in wdf.groupby("year_start"):
        ys_int = int(ys)
        if ys_int < 1997 or ys_int > 2022:
            continue
        sw = g[g["month"].isin([6, 7, 8, 9])]["rain"].sum(min_count=1)
        ne = g[g["month"].isin([10, 11, 12])]["rain"].sum(min_count=1)
        tot_rain = g["rain"].sum(min_count=1)
        tot_et0 = g["et0"].sum(min_count=1)
        records.append(
            {
                "district": district,
                "year_start": ys_int,
                "weather_days": int(len(g)),
                "weather_missing_cells": int(g[["t_mean", "t_max", "t_min", "rain", "et0", "rh"]].isna().sum().sum()),
                "total_rain_mm": round(float(tot_rain), 2) if pd.notna(tot_rain) else None,
                "sw_monsoon_rain_mm": round(float(sw), 2) if pd.notna(sw) else None,
                "ne_monsoon_rain_mm": round(float(ne), 2) if pd.notna(ne) else None,
                "mean_temp_c": round(float(g["t_mean"].mean()), 2),
                "mean_temp_max_c": round(float(g["t_max"].mean()), 2),
                "mean_temp_min_c": round(float(g["t_min"].mean()), 2),
                "hot_days_gt_35c": int((g["t_max"] > 35.0).sum()),
                "rainy_days_gt_1mm": int((g["rain"] > 1.0).sum()),
                "total_et0_mm": round(float(tot_et0), 2) if pd.notna(tot_et0) else None,
                "mean_rh_pct": round(float(g["rh"].mean()), 2),
                "water_balance_mm": (
                    round(float(tot_rain - tot_et0), 2) if pd.notna(tot_rain) and pd.notna(tot_et0) else None
                ),
            }
        )
    return pd.DataFrame(records)


def build_lag_features(df: pd.DataFrame) -> pd.DataFrame:
    """Strictly uses ONLY prior agricultural years (shift >= 1) — zero same-year leakage."""
    out = df.sort_values(["district", "year_start"]).copy()
    grp = out.groupby("district")["yield_reported_t_ha"]
    out["lag1_yield_t_ha"] = grp.shift(1)
    out["lag2_yield_t_ha"] = grp.shift(2)
    out["rolling3y_mean_yield_t_ha"] = grp.transform(lambda s: s.shift(1).rolling(3, min_periods=1).mean()).round(4)
    out["prior_expanding_mean_yield_t_ha"] = grp.transform(
        lambda s: s.shift(1).expanding(min_periods=1).mean()
    ).round(4)
    return out


def _print_dry_run_plan(
    manifest: dict,
    batch_size: int,
    max_districts: int,
    quota_ledger: QuotaLedger,
    chunk_spacing_s: float,
) -> None:
    entries = manifest["districts"]
    valid = [e["district"] for e in entries if e["status"] == "valid"]
    invalid = [e for e in entries if e["status"] in ("invalid", "corrupt")]
    missing = [e["district"] for e in entries if e["status"] == "missing"]
    chunks = build_date_chunks()
    chunk_progress = manifest.get("chunk_progress", {})
    selected_districts = missing[:max_districts] if max_districts >= 0 else missing
    per_district_cost = sum(estimate_weighted_calls(1, num_days=cd) for _, _, cd in chunks)
    total_remaining_cost = per_district_cost * len(missing)

    planned_requests: list[dict] = []
    planned_cost = 0
    for dist in selected_districts:
        done = set(chunk_progress.get(dist, {}).get("completed_chunks", []))
        for c_idx, (c_start, c_end, c_days) in enumerate(chunks, 1):
            if c_idx in done:
                continue
            c_cost = estimate_weighted_calls(1, num_days=c_days)
            allowed, blocking_win, rem, eff, next_utc = quota_ledger.check_budget(c_cost)
            planned_cost += c_cost
            planned_requests.append(
                {
                    "district": dist,
                    "chunk_index": c_idx,
                    "start_date": c_start,
                    "end_date": c_end,
                    "days": c_days,
                    "estimated_weighted_calls": c_cost,
                    "fits_rolling_budgets_now": allowed,
                    "blocking_window": blocking_win,
                    "next_eligible_utc": next_utc,
                }
            )

    snap = quota_ledger.snapshot()
    summary = {
        "mode": "dry-run (no HTTP requests performed)",
        "total_districts": len(DISTRICT_COORDS),
        "valid_cached_count": len(valid),
        "invalid_or_corrupt_count": len(invalid),
        "missing_count": len(missing),
        "batch_size": batch_size,
        "chunk_spacing_s": chunk_spacing_s,
        "max_districts_this_run": max_districts,
        "date_chunks": [
            {
                "chunk_index": i + 1,
                "start_date": cs,
                "end_date": ce,
                "days": cd,
                "estimated_weighted_calls": estimate_weighted_calls(1, num_days=cd),
                "fits_minute_budget": estimate_weighted_calls(1, num_days=cd) <= quota_ledger.effective_limit("minute"),
            }
            for i, (cs, ce, cd) in enumerate(chunks)
        ],
        "cached_districts": valid,
        "invalid_districts": [{"district": e["district"], "issues": e.get("issues", [])} for e in invalid],
        "chunk_progress": chunk_progress,
        "missing_districts": missing,
        "planned_http_requests_count": len(planned_requests),
        "planned_http_requests_preview": planned_requests[:6],
        "rolling_quota_windows": snap["windows"],
        "quota_estimate": {
            "free_tier_minute_limit": FREE_TIER_MINUTE_WEIGHTED_CALLS,
            "free_tier_hour_limit": FREE_TIER_HOUR_WEIGHTED_CALLS,
            "free_tier_daily_limit": FREE_TIER_DAILY_WEIGHTED_CALLS,
            "estimated_per_chunk": estimate_weighted_calls(1, num_days=chunks[0][2]),
            "estimated_per_district": per_district_cost,
            "estimated_this_run": planned_cost,
            "estimated_all_remaining": total_remaining_cost,
            "all_chunks_fit_minute_budget": all(
                estimate_weighted_calls(1, num_days=cd) <= quota_ledger.effective_limit("minute")
                for _, _, cd in chunks
            ),
            "fits_single_daily_window": planned_cost <= quota_ledger.effective_limit("day"),
            "estimated_days_for_all_remaining": (
                0
                if total_remaining_cost == 0
                else int(np.ceil(total_remaining_cost / max(1, quota_ledger.effective_limit("day"))))
            ),
            "total_http_requests_all_remaining": len(missing) * len(chunks)
            - sum(len(v.get("completed_chunks", [])) for v in chunk_progress.values()),
        },
        "remaining_after_this_run": max(0, len(missing) - len(selected_districts)),
    }
    print(json.dumps(summary, indent=2))


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="AgriFlux Phase 5 — Tamil Nadu Rice Yield Dataset Preparation"
    )
    parser.add_argument("--dry-run", action="store_true", help="Plan chunked requests and estimate quota without HTTP calls.")
    parser.add_argument("--validate-cache", action="store_true", help="Validate existing weather cache and exit.")
    parser.add_argument("--batch-size", type=int, default=1, help="Districts per Open-Meteo request (default: 1 for initial chunked verification).")
    parser.add_argument("--chunk-spacing", type=float, default=CHUNK_SPACING_S, help="Seconds to wait between sequential HTTP requests (default: 61.0).")
    parser.add_argument("--max-districts", type=int, default=12, help="Maximum districts to fetch in this run (default: 12).")
    parser.add_argument("--reserve-minute", type=int, default=DEFAULT_RESERVE_MINUTE, help="Reserve margin for rolling 60s budget (default: 0).")
    parser.add_argument("--reserve-hour", type=int, default=DEFAULT_RESERVE_HOUR, help="Reserve margin for rolling 1h budget (default: 250).")
    parser.add_argument("--reserve-day", type=int, default=DEFAULT_RESERVE_DAY, help="Reserve margin for rolling 24h budget (default: 500).")
    parser.add_argument("--resume", action="store_true", default=True, help="Reuse valid cached districts and chunks and resume from manifest (default: enabled).")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for jitter/reproducibility (default: 42).")
    return parser


def _checkpoint_manifest(
    cache_dir: Path,
    quota_ledger: QuotaLedger,
    previous_status: str | None = None,
) -> dict:
    manifest = audit_weather_cache(cache_dir, previous_status=previous_status)
    manifest["quota_usage"] = quota_ledger.snapshot()
    save_progress_manifest(manifest, cache_dir)
    return manifest


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    if args.batch_size < 1 or args.batch_size > 10:
        parser.error("--batch-size must be between 1 and 10.")
    if args.chunk_spacing < 0:
        parser.error("--chunk-spacing must be >= 0.")
    if args.max_districts < 0:
        parser.error("--max-districts must be >= 0.")
    if args.reserve_minute < 0 or args.reserve_hour < 0 or args.reserve_day < 0:
        parser.error("Reserve margins must be >= 0.")

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    WEATHER_CACHE_DIR.mkdir(parents=True, exist_ok=True)

    # Load existing rolling quota ledger BEFORE auditing/writing the manifest
    quota_ledger = QuotaLedger.from_manifest(
        WEATHER_CACHE_DIR / MANIFEST_FILENAME,
        reserve_minute=args.reserve_minute,
        reserve_hour=args.reserve_hour,
        reserve_day=args.reserve_day,
    )

    # Step 1: Validate existing cache (read-only; never deletes or replaces valid/invalid files)
    manifest = _checkpoint_manifest(WEATHER_CACHE_DIR, quota_ledger)
    summary = manifest["summary"]

    if args.validate_cache:
        print(json.dumps(summary, indent=2))
        invalid = [e for e in manifest["districts"] if e["status"] in ("invalid", "corrupt")]
        if invalid:
            print("INVALID/CORRUPT CACHE FILES (preserved untouched):")
            for e in invalid:
                print(f"  - {e['district']}: {e.get('issues', [])}")
            return 1
        print(f"Cache OK: {summary['valid_cached']}/{summary['total_districts']} valid, {summary['missing']} missing.")
        return 0

    if args.dry_run:
        _print_dry_run_plan(
            manifest,
            batch_size=args.batch_size,
            max_districts=args.max_districts,
            quota_ledger=quota_ledger,
            chunk_spacing_s=args.chunk_spacing,
        )
        return 0

    # Refuse to silently overwrite invalid/corrupt cache files
    invalid = [e for e in manifest["districts"] if e["status"] in ("invalid", "corrupt")]
    if invalid:
        print(
            "ABORTING: Invalid/corrupt cache file(s) detected. Inspect and resolve before fetching:\n"
            + "\n".join(f"  - {e['district']}: {e.get('issues', [])}" for e in invalid),
            file=sys.stderr,
        )
        return 1

    # Step 2: Fetch missing districts sequentially using validated date-range chunks
    missing_districts = [e["district"] for e in manifest["districts"] if e["status"] == "missing"]
    selected_districts = (
        missing_districts[: args.max_districts] if args.max_districts >= 0 else missing_districts
    )
    chunks = build_date_chunks()
    fetched_districts = 0
    cached_hits = summary["valid_cached"]
    requests_sent = 0
    rng = random.Random(args.seed)

    if selected_districts:
        print(
            f"Chunked weather ingestion starting: {cached_hits}/{summary['total_districts']} valid cached, "
            f"{len(missing_districts)} missing, targeting {len(selected_districts)} district(s) "
            f"({len(chunks)} chunks/district, spacing={args.chunk_spacing:.1f}s).",
            flush=True,
        )
        try:
            with httpx.Client() as client:
                for d_idx, dist in enumerate(selected_districts, 1):
                    chunk_payloads: list[dict] = []
                    for c_idx, (c_start, c_end, c_days) in enumerate(chunks, 1):
                        c_path = chunk_cache_path(dist, c_idx, c_start, c_end, WEATHER_CACHE_DIR)
                        # Resume: reuse valid completed chunk without refetching
                        if c_path.exists():
                            try:
                                existing_cp = json.loads(c_path.read_text(encoding="utf-8"))
                                if not validate_chunk_payload(dist, c_start, c_end, existing_cp):
                                    print(
                                        f"  [{d_idx}/{len(selected_districts)}] {dist} chunk {c_idx}/{len(chunks)} "
                                        f"({c_start}..{c_end}): reused from checkpoint.",
                                        flush=True,
                                    )
                                    chunk_payloads.append(existing_cp)
                                    continue
                            except Exception:
                                pass

                        if requests_sent > 0 and args.chunk_spacing > 0:
                            time.sleep(args.chunk_spacing)

                        c_cost = estimate_weighted_calls(1, num_days=c_days)
                        quota_ledger.ensure_budget(c_cost, [dist])
                        print(
                            f"  [{d_idx}/{len(selected_districts)}] {dist} chunk {c_idx}/{len(chunks)} "
                            f"({c_start}..{c_end}, {c_days}d, est. {c_cost} weighted calls)...",
                            flush=True,
                        )
                        results = fetch_weather_batch(
                            [dist],
                            client,
                            start_date=c_start,
                            end_date=c_end,
                            num_days=c_days,
                            rng=rng,
                            quota_ledger=quota_ledger,
                        )
                        requests_sent += 1
                        _, cp = results[0]
                        atomic_write_json(c_path, cp)
                        chunk_payloads.append(cp)
                        _checkpoint_manifest(
                            WEATHER_CACHE_DIR,
                            quota_ledger,
                            previous_status=f"chunk_{c_idx}_saved_{dist}",
                        )

                    # Merge & verify full district payload before atomic final publish
                    merged = merge_district_chunks(dist, chunk_payloads)
                    atomic_write_json(district_cache_path(dist, WEATHER_CACHE_DIR), merged)
                    fetched_districts += 1
                    manifest = _checkpoint_manifest(
                        WEATHER_CACHE_DIR,
                        quota_ledger,
                        previous_status=f"district_complete_{dist}_fetched_{fetched_districts}",
                    )
                    print(
                        f"  [{d_idx}/{len(selected_districts)}] {dist} merged & verified "
                        f"({manifest['summary']['valid_cached']}/{summary['total_districts']} valid).",
                        flush=True,
                    )
        except BudgetExceededError as exc:
            manifest = _checkpoint_manifest(
                WEATHER_CACHE_DIR,
                quota_ledger,
                previous_status=f"budget_exceeded_{exc.window}_next_{exc.next_eligible_utc or 'date_split_required'}",
            )
            print(f"\nBUDGET GUARD STOPPED EXECUTION — no request launched.\n{exc}", file=sys.stderr)
            print(
                f"Progress saved: {manifest['summary']['valid_cached']}/{summary['total_districts']} valid, "
                f"{manifest['summary']['missing']} missing.",
                file=sys.stderr,
            )
            return 3
        except QuotaExhaustedError as exc:
            manifest = _checkpoint_manifest(
                WEATHER_CACHE_DIR,
                quota_ledger,
                previous_status=f"quota_exhausted_retry_after_{exc.retry_after_s}s_on_{','.join(exc.batch)}",
            )
            print(f"\nQUOTA EXHAUSTED — checkpointed progress and exiting cleanly.\n{exc}", file=sys.stderr)
            print(
                f"Progress saved: {manifest['summary']['valid_cached']}/{summary['total_districts']} valid, "
                f"{manifest['summary']['missing']} missing.",
                file=sys.stderr,
            )
            return 2

    # Check completeness before building final model splits
    final_manifest = _checkpoint_manifest(WEATHER_CACHE_DIR, quota_ledger)
    if final_manifest["summary"]["valid_cached"] < len(DISTRICT_COORDS):
        print(
            f"Checkpoint complete: {final_manifest['summary']['valid_cached']}/{len(DISTRICT_COORDS)} "
            f"districts valid, {final_manifest['summary']['missing']} still missing. "
            "Re-run with --resume after quota reset to finish remaining districts.",
            flush=True,
        )
        return 0

    # Step 3: Parse APY & aggregate all 38 districts into final leakage-free splits
    apy_df, apy_stats = parse_apy_wide_html(RAW_APY_PATH)
    apy_df.to_csv(OUTPUT_DIR / "tn_rice_apy_long.csv", index=False)
    print(
        f"Parsed APY: {apy_stats['complete_rows']} complete, "
        f"{apy_stats['partial_rows']} partial, {apy_stats['outlier_rows_flagged']} flagged outliers.",
        flush=True,
    )

    districts = sorted(DISTRICT_COORDS.keys())
    weather_frames: list[pd.DataFrame] = []
    for dist in districts:
        payload = json.loads(district_cache_path(dist, WEATHER_CACHE_DIR).read_text(encoding="utf-8"))
        weather_frames.append(aggregate_agri_year_weather(dist, payload))

    weather_all = pd.concat(weather_frames, ignore_index=True)

    # Merge ONLY complete APY rows with weather
    complete_df = apy_df[apy_df["is_complete"]].copy()
    merged = complete_df.merge(weather_all, on=["district", "year_start"], how="left")

    # Add strictly leakage-free historical lag features
    featured = build_lag_features(merged)

    # Preserve raw same-year area & production in audit CSVs only; exclude from model splits
    featured.to_csv(OUTPUT_DIR / "tn_rice_yield_features.csv", index=False)

    leakage_free_cols = [
        "district",
        "agricultural_year",
        "year_start",
        "boundary_flag",
        "is_outlier",
        "total_rain_mm",
        "sw_monsoon_rain_mm",
        "ne_monsoon_rain_mm",
        "mean_temp_c",
        "mean_temp_max_c",
        "mean_temp_min_c",
        "hot_days_gt_35c",
        "rainy_days_gt_1mm",
        "total_et0_mm",
        "mean_rh_pct",
        "water_balance_mm",
        "lag1_yield_t_ha",
        "lag2_yield_t_ha",
        "rolling3y_mean_yield_t_ha",
        "prior_expanding_mean_yield_t_ha",
        "yield_reported_t_ha",
    ]
    model_df = featured[leakage_free_cols].copy()

    train_df = model_df[model_df["year_start"] <= 2016].copy()
    val_df = model_df[(model_df["year_start"] >= 2017) & (model_df["year_start"] <= 2019)].copy()
    test_df = model_df[model_df["year_start"] >= 2020].copy()

    train_df.to_csv(OUTPUT_DIR / "train.csv", index=False)
    val_df.to_csv(OUTPUT_DIR / "val.csv", index=False)
    test_df.to_csv(OUTPUT_DIR / "test.csv", index=False)

    weather_missing = int(merged["total_rain_mm"].isna().sum())
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "scope": {
            "state": "Tamil Nadu",
            "crop": "Rice",
            "season": "Whole Year",
            "years": "1997-98 to 2022-23",
        },
        "apy_stats": apy_stats,
        "weather": {
            "provider": f"Open-Meteo Historical Weather Archive API ({OPEN_METEO_ARCHIVE_URL})",
            "districts_covered": len(districts),
            "districts_fetched_live": fetched,
            "districts_from_cache": cached_hits,
            "weather_rows_total": int(len(weather_all)),
            "unmatched_yield_weather_rows": weather_missing,
            "missing_weather_cells_sum": int(weather_all["weather_missing_cells"].sum()),
        },
        "splits_chronological": {
            "train": {"years": "1997-98 to 2016-17", "rows": int(len(train_df)), "districts": int(train_df["district"].nunique())},
            "val": {"years": "2017-18 to 2019-20", "rows": int(len(val_df)), "districts": int(val_df["district"].nunique())},
            "test": {"years": "2020-21 to 2022-23", "rows": int(len(test_df)), "districts": int(test_df["district"].nunique())},
        },
        "leakage_safeguards": {
            "same_year_area_in_model_splits": "area_ha" in train_df.columns,
            "same_year_production_in_model_splits": "production_tonnes" in train_df.columns,
            "lag_features_strictly_shifted": True,
            "outliers_retained_and_flagged": True,
        },
        "missing_lag_counts_in_all_rows": {
            "lag1_yield_t_ha": int(model_df["lag1_yield_t_ha"].isna().sum()),
            "lag2_yield_t_ha": int(model_df["lag2_yield_t_ha"].isna().sum()),
        },
        "outputs": {
            "apy_long": str(OUTPUT_DIR / "tn_rice_apy_long.csv"),
            "features_with_audit_cols": str(OUTPUT_DIR / "tn_rice_yield_features.csv"),
            "train": str(OUTPUT_DIR / "train.csv"),
            "val": str(OUTPUT_DIR / "val.csv"),
            "test": str(OUTPUT_DIR / "test.csv"),
        },
    }
    (OUTPUT_DIR / "preprocessing_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
