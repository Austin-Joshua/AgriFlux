"""Unit tests for AgriFlux Phase 5 resumable Open-Meteo weather ingestion."""
from __future__ import annotations

import json
import random
import sys
from pathlib import Path
from unittest.mock import MagicMock

import httpx
import pytest

ML_ROOT = Path(__file__).resolve().parents[1]
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from yield_model import prepare_yield_dataset as mod


def _make_valid_payload(
    district: str,
    *,
    start_date: str | None = None,
    end_date: str | None = None,
    lat_offset: float = 0.01,
    lon_offset: float = -0.01,
) -> dict:
    lat, lon = mod.DISTRICT_COORDS[district]
    import pandas as pd

    dates = mod.EXPECTED_DATES if (start_date is None and end_date is None) else pd.date_range(start_date, end_date, freq="D")
    times = [d.strftime("%Y-%m-%d") for d in dates]
    n = len(times)
    daily = {"time": times}
    for var in mod.REQUIRED_WEATHER_VARS:
        daily[var] = [1.0] * n
    return {
        "latitude": lat + lat_offset,
        "longitude": lon + lon_offset,
        "timezone": "Asia/Kolkata",
        "elevation": 50.0,
        "daily_units": {v: "unit" for v in mod.REQUIRED_WEATHER_VARS},
        "daily": daily,
    }


def _mock_response(status_code: int, json_data=None, headers: dict | None = None) -> httpx.Response:
    req = httpx.Request("GET", mod.OPEN_METEO_ARCHIVE_URL)
    if json_data is not None:
        return httpx.Response(status_code, json=json_data, headers=headers or {}, request=req)
    return httpx.Response(status_code, text="", headers=headers or {}, request=req)


def test_weighted_call_estimate_matches_formula():
    # 1 location, 9496 days, 6 vars -> 1 * max(1, 0.6) * (9496/14) = 678
    assert mod.estimate_weighted_calls(1) == 678
    assert mod.estimate_weighted_calls(4) == round(4 * (9496 / 14))
    assert mod.estimate_weighted_calls(0) == 0


def test_multi_location_response_mapping_preserves_order():
    batch = ["Namakkal", "Perambalur", "Pudukkottai"]
    raw = [_make_valid_payload(d) for d in batch]
    mapped = mod.parse_and_validate_batch_response(batch, raw)
    assert [d for d, _ in mapped] == batch
    for dist, payload in mapped:
        assert abs(payload["latitude"] - mod.DISTRICT_COORDS[dist][0]) <= mod.COORD_TOLERANCE_DEG


def test_single_location_response_accepts_dict():
    raw = _make_valid_payload("Namakkal")
    mapped = mod.parse_and_validate_batch_response(["Namakkal"], raw)
    assert len(mapped) == 1
    assert mapped[0][0] == "Namakkal"


def test_incorrect_response_array_length_fails_loudly():
    batch = ["Namakkal", "Perambalur", "Pudukkottai"]
    raw = [_make_valid_payload("Namakkal"), _make_valid_payload("Perambalur")]
    with pytest.raises(mod.WeatherValidationError, match="length mismatch"):
        mod.parse_and_validate_batch_response(batch, raw)


def test_coordinate_mismatch_fails_loudly():
    batch = ["Namakkal", "Perambalur"]
    # Swap the payloads so coordinates do not match their requested district
    raw = [_make_valid_payload("Perambalur"), _make_valid_payload("Namakkal")]
    with pytest.raises(mod.WeatherValidationError, match="coord mismatch"):
        mod.parse_and_validate_batch_response(batch, raw)


def test_validation_catches_missing_duplicate_null_and_missing_var():
    # Missing variable
    p1 = _make_valid_payload("Namakkal")
    del p1["daily"]["et0_fao_evapotranspiration"]
    assert any("missing_var=et0_fao_evapotranspiration" in e for e in mod.validate_district_payload("Namakkal", *mod.DISTRICT_COORDS["Namakkal"], p1))

    # Null value
    p2 = _make_valid_payload("Namakkal")
    p2["daily"]["precipitation_sum"][10] = None
    assert any("null_values:precipitation_sum=1" in e for e in mod.validate_district_payload("Namakkal", *mod.DISTRICT_COORDS["Namakkal"], p2))

    # Duplicate & missing date
    p3 = _make_valid_payload("Namakkal")
    p3["daily"]["time"][5] = p3["daily"]["time"][4]
    issues = mod.validate_district_payload("Namakkal", *mod.DISTRICT_COORDS["Namakkal"], p3)
    assert any("duplicate_dates=1" in e for e in issues)
    assert any("missing_dates=1" in e for e in issues)


def test_atomic_write_json_no_tmp_leftover_and_preserves_on_error(tmp_path: Path, monkeypatch):
    target = tmp_path / "namakkal_1997_2023.json"
    mod.atomic_write_json(target, {"ok": True})
    assert target.exists()
    assert json.loads(target.read_text(encoding="utf-8")) == {"ok": True}
    assert not target.with_suffix(target.suffix + ".tmp").exists()

    # Simulate failure during os.replace -> original file must remain intact and .tmp removed
    def _boom(_src, _dst):
        raise OSError("simulated disk error")

    monkeypatch.setattr(mod.os, "replace", _boom)
    with pytest.raises(OSError, match="simulated disk error"):
        mod.atomic_write_json(target, {"ok": False})
    assert json.loads(target.read_text(encoding="utf-8")) == {"ok": True}
    assert not target.with_suffix(target.suffix + ".tmp").exists()


def test_interrupted_download_retries_with_backoff_and_succeeds():
    sleeps: list[float] = []
    client = MagicMock(spec=httpx.Client)
    batch = ["Namakkal", "Perambalur"]
    client.get.side_effect = [
        httpx.ReadTimeout("timeout 1"),
        httpx.ConnectError("connection reset"),
        _mock_response(200, [_make_valid_payload(d) for d in batch]),
    ]

    result = mod.fetch_weather_batch(
        batch,
        client,
        rng=random.Random(42),
        sleep_fn=sleeps.append,
        max_retries=3,
    )
    assert [d for d, _ in result] == batch
    assert len(sleeps) == 2
    assert sleeps[1] > sleeps[0]  # exponential backoff


def test_retry_after_long_exits_immediately_without_sleeping():
    sleeps: list[float] = []
    client = MagicMock(spec=httpx.Client)
    client.get.return_value = _mock_response(429, headers={"Retry-After": "49673"})

    with pytest.raises(mod.QuotaExhaustedError) as exc_info:
        mod.fetch_weather_batch(["Namakkal"], client, sleep_fn=sleeps.append)

    assert exc_info.value.retry_after_s == 49673.0
    assert sleeps == []  # must NOT sleep for hours
    assert client.get.call_count == 1  # no unnecessary retries after 429


def test_retry_after_short_waits_once_then_succeeds():
    sleeps: list[float] = []
    client = MagicMock(spec=httpx.Client)
    batch = ["Namakkal"]
    client.get.side_effect = [
        _mock_response(429, headers={"Retry-After": "10"}),
        _mock_response(200, _make_valid_payload("Namakkal")),
    ]

    result = mod.fetch_weather_batch(batch, client, rng=random.Random(42), sleep_fn=sleeps.append)
    assert len(result) == 1
    assert len(sleeps) == 1
    assert 10.0 <= sleeps[0] <= 12.5


def test_quota_exhaustion_main_checkpoints_manifest_and_exits_2(tmp_path: Path, monkeypatch):
    cache_dir = tmp_path / "weather_cache"
    out_dir = tmp_path / "out"
    cache_dir.mkdir()
    # Pre-seed 1 valid district cache
    mod.atomic_write_json(mod.district_cache_path("Ariyalur", cache_dir), _make_valid_payload("Ariyalur"))

    monkeypatch.setattr(mod, "WEATHER_CACHE_DIR", cache_dir)
    monkeypatch.setattr(mod, "OUTPUT_DIR", out_dir)

    def _raise_quota(batch, _client, **_kwargs):
        raise mod.QuotaExhaustedError("quota hit", retry_after_s=36000.0, batch=batch)

    monkeypatch.setattr(mod, "fetch_weather_batch", _raise_quota)
    monkeypatch.setattr(mod, "FREE_TIER_MINUTE_WEIGHTED_CALLS", 10_000)

    exit_code = mod.main(["--batch-size", "2", "--max-districts", "4"])
    assert exit_code == 2

    manifest = json.loads((cache_dir / mod.MANIFEST_FILENAME).read_text(encoding="utf-8"))
    assert manifest["summary"]["valid_cached"] == 1
    assert manifest["summary"]["missing"] == 37
    assert "quota_exhausted" in manifest["previous_task_status"]


def test_manifest_based_resumption_skips_valid_cached_districts(tmp_path: Path, monkeypatch):
    cache_dir = tmp_path / "weather_cache"
    out_dir = tmp_path / "out"
    cache_dir.mkdir()
    pre_cached = ["Ariyalur", "Chengalpattu"]
    for d in pre_cached:
        mod.atomic_write_json(mod.district_cache_path(d, cache_dir), _make_valid_payload(d))

    monkeypatch.setattr(mod, "WEATHER_CACHE_DIR", cache_dir)
    monkeypatch.setattr(mod, "OUTPUT_DIR", out_dir)
    monkeypatch.setattr(mod, "FREE_TIER_MINUTE_WEIGHTED_CALLS", 10_000)

    requested_batches: list[list[str]] = []

    def _fake_fetch(batch, _client, **kwargs):
        requested_batches.append(list(batch))
        return [
            (
                d,
                _make_valid_payload(
                    d,
                    start_date=kwargs.get("start_date"),
                    end_date=kwargs.get("end_date"),
                ),
            )
            for d in batch
        ]

    monkeypatch.setattr(mod, "fetch_weather_batch", _fake_fetch)
    monkeypatch.setattr(mod.time, "sleep", lambda _s: None)

    exit_code = mod.main(["--batch-size", "1", "--max-districts", "2", "--chunk-spacing", "0"])
    assert exit_code == 0

    flat_requested = [d for b in requested_batches for d in b]
    assert "Ariyalur" not in flat_requested
    assert "Chengalpattu" not in flat_requested
    assert len(set(flat_requested)) == 2
    # 2 districts * 2 chunks = 4 chunk requests
    assert len(requested_batches) == 4

    manifest = json.loads((cache_dir / mod.MANIFEST_FILENAME).read_text(encoding="utf-8"))
    assert manifest["summary"]["valid_cached"] == 4
    assert manifest["summary"]["missing"] == 34


def test_quota_minute_budget_exhaustion_and_single_request_guard():
    ledger = mod.QuotaLedger(limit_minute=600, limit_hour=5000, limit_day=10000)
    t0 = 1_700_000_000.0
    # Single 26-year location (678 calls) exceeds 600/min even when window is empty
    allowed, win, remaining, eff, next_utc = ledger.check_budget(678, now_ts=t0)
    assert allowed is False
    assert win == "minute"
    assert remaining == 600
    assert eff == 600
    assert next_utc is None

    # Normal rolling minute exhaustion with smaller chunk (339 calls)
    ledger.record(339, ["Namakkal"], status="ok", now_ts=t0)
    allowed2, win2, rem2, _, next_utc2 = ledger.check_budget(339, now_ts=t0 + 10.0)
    assert allowed2 is False
    assert win2 == "minute"
    assert rem2 == 261
    assert next_utc2 is not None


def test_quota_hour_budget_exhaustion_with_reserve():
    ledger = mod.QuotaLedger(
        limit_minute=10_000,
        limit_hour=5_000,
        limit_day=10_000,
        reserve_hour=250,
    )
    t0 = 1_700_000_000.0
    ledger.record(4_500, ["A"], status="ok", now_ts=t0)
    # Effective hour limit is 4,750 -> only 250 remaining
    allowed, win, rem, eff, next_utc = ledger.check_budget(300, now_ts=t0 + 60.0)
    assert allowed is False
    assert win == "hour"
    assert rem == 250
    assert eff == 4_750
    assert next_utc is not None


def test_quota_day_budget_exhaustion_with_reserve():
    ledger = mod.QuotaLedger(
        limit_minute=10_000,
        limit_hour=10_000,
        limit_day=10_000,
        reserve_day=500,
    )
    t0 = 1_700_000_000.0
    ledger.record(9_000, ["A"], status="ok", now_ts=t0)
    # Effective day limit is 9,500 -> only 500 remaining
    allowed, win, rem, eff, next_utc = ledger.check_budget(678, now_ts=t0 + 7200.0)
    assert allowed is False
    assert win == "day"
    assert rem == 500
    assert eff == 9_500
    assert next_utc is not None


def test_quota_resume_after_window_expires():
    ledger = mod.QuotaLedger(limit_minute=600, limit_hour=5_000, limit_day=10_000)
    t0 = 1_700_000_000.0
    ledger.record(350, ["Namakkal"], status="ok", now_ts=t0)
    assert ledger.check_budget(350, now_ts=t0 + 30.0)[0] is False
    # After 61s, the 60s rolling window has released the 350-call event
    assert ledger.check_budget(350, now_ts=t0 + 61.0)[0] is True


def test_no_http_request_launched_when_budget_insufficient():
    ledger = mod.QuotaLedger(limit_minute=600, limit_hour=5_000, limit_day=10_000)
    client = MagicMock(spec=httpx.Client)
    with pytest.raises(mod.BudgetExceededError) as exc_info:
        mod.fetch_weather_batch(["Namakkal"], client, quota_ledger=ledger)
    assert exc_info.value.window == "minute"
    assert client.get.call_count == 0


def test_interrupted_execution_budget_guard_persists_manifest_and_exits_3(tmp_path: Path, monkeypatch):
    cache_dir = tmp_path / "weather_cache"
    out_dir = tmp_path / "out"
    cache_dir.mkdir()
    mod.atomic_write_json(mod.district_cache_path("Ariyalur", cache_dir), _make_valid_payload("Ariyalur"))

    monkeypatch.setattr(mod, "WEATHER_CACHE_DIR", cache_dir)
    monkeypatch.setattr(mod, "OUTPUT_DIR", out_dir)

    # Enforce tight minute reserve so chunk 1 (339 calls) > effective minute limit (300)
    exit_code = mod.main(["--batch-size", "1", "--max-districts", "1", "--reserve-minute", "300"])
    assert exit_code == 3

    manifest = json.loads((cache_dir / mod.MANIFEST_FILENAME).read_text(encoding="utf-8"))
    assert manifest["summary"]["valid_cached"] == 1
    assert "budget_exceeded_minute" in manifest["previous_task_status"]
    assert "windows" in manifest["quota_usage"]
    assert manifest["quota_usage"]["events"] == []


def test_date_chunks_cover_exact_range_without_overlap_or_gaps():
    import pandas as pd

    chunks = mod.build_date_chunks()
    assert len(chunks) == 2
    (s1, e1, d1), (s2, e2, d2) = chunks
    assert s1 == mod.WEATHER_START_DATE
    assert e2 == mod.WEATHER_END_DATE
    assert d1 + d2 == mod.EXPECTED_WEATHER_DAYS
    assert d1 == 4748
    assert d2 == 4748

    # Next day after chunk 1 end must equal chunk 2 start (no gap, no overlap)
    assert (pd.Timestamp(e1) + pd.Timedelta(days=1)).strftime("%Y-%m-%d") == s2
    assert set(pd.date_range(s1, e1)).isdisjoint(set(pd.date_range(s2, e2)))

    # Individual chunk weight fits strictly under 600 calls/min
    assert mod.estimate_weighted_calls(1, num_days=d1) == 339
    assert mod.estimate_weighted_calls(1, num_days=d2) == 339
    assert mod.estimate_weighted_calls(1, num_days=d1) < mod.FREE_TIER_MINUTE_WEIGHTED_CALLS


def test_chunk_merge_ordering_and_integrity():
    (s1, e1, _), (s2, e2, _) = mod.build_date_chunks()
    c1 = _make_valid_payload("Namakkal", start_date=s1, end_date=e1)
    c2 = _make_valid_payload("Namakkal", start_date=s2, end_date=e2)

    # Pass chunks out of order -> merge must sort chronologically and match 9,496 days
    merged = mod.merge_district_chunks("Namakkal", [c2, c1])
    assert len(merged["daily"]["time"]) == mod.EXPECTED_WEATHER_DAYS
    assert merged["daily"]["time"][0] == mod.WEATHER_START_DATE
    assert merged["daily"]["time"][-1] == mod.WEATHER_END_DATE
    assert mod.validate_district_payload("Namakkal", *mod.DISTRICT_COORDS["Namakkal"], merged) == []


def test_chunk_merge_rejects_duplicate_dates_and_coord_mismatch():
    (s1, e1, _), (s2, e2, _) = mod.build_date_chunks()
    c1 = _make_valid_payload("Namakkal", start_date=s1, end_date=e1)
    c2_dup = _make_valid_payload("Namakkal", start_date=e1, end_date=e2)
    with pytest.raises(mod.WeatherValidationError, match="duplicate date"):
        mod.merge_district_chunks("Namakkal", [c1, c2_dup])

    c2_wrong_coord = _make_valid_payload("Perambalur", start_date=s2, end_date=e2)
    with pytest.raises(mod.WeatherValidationError, match="coordinate mismatch"):
        mod.merge_district_chunks("Namakkal", [c1, c2_wrong_coord])


def test_chunk_validation_catches_null_and_missing_date():
    s1, e1, _ = mod.build_date_chunks()[0]
    cp = _make_valid_payload("Namakkal", start_date=s1, end_date=e1)
    cp["daily"]["temperature_2m_mean"][3] = None
    issues = mod.validate_chunk_payload("Namakkal", s1, e1, cp)
    assert any("null_values:temperature_2m_mean=1" in e for e in issues)

    cp2 = _make_valid_payload("Namakkal", start_date=s1, end_date=e1)
    for k in cp2["daily"]:
        cp2["daily"][k].pop()
    issues2 = mod.validate_chunk_payload("Namakkal", s1, e1, cp2)
    assert any("missing_dates=1" in e for e in issues2)


def test_interrupted_first_and_second_chunk_resume_without_refetching(tmp_path: Path, monkeypatch):
    cache_dir = tmp_path / "weather_cache"
    out_dir = tmp_path / "out"
    cache_dir.mkdir()
    monkeypatch.setattr(mod, "WEATHER_CACHE_DIR", cache_dir)
    monkeypatch.setattr(mod, "OUTPUT_DIR", out_dir)
    monkeypatch.setattr(mod, "FREE_TIER_MINUTE_WEIGHTED_CALLS", 10_000)

    # Pre-seed Ariyalur as complete so the first missing district is Chengalpattu
    mod.atomic_write_json(mod.district_cache_path("Ariyalur", cache_dir), _make_valid_payload("Ariyalur"))

    calls: list[tuple[str, str, str]] = []

    def _fail_chunk1(batch, _client, **kwargs):
        calls.append((batch[0], kwargs["start_date"], kwargs["end_date"]))
        raise mod.QuotaExhaustedError("hit on chunk 1", retry_after_s=36000.0, batch=batch)

    # Run 1: Interrupted on chunk 1 -> no final cache published, no chunk checkpoint saved
    monkeypatch.setattr(mod, "fetch_weather_batch", _fail_chunk1)
    assert mod.main(["--batch-size", "1", "--max-districts", "1", "--chunk-spacing", "0"]) == 2
    assert not mod.district_cache_path("Chengalpattu", cache_dir).exists()

    # Run 2: Chunk 1 succeeds, chunk 2 interrupted -> chunk 1 saved, no partial final cache
    calls.clear()

    def _ok_c1_fail_c2(batch, _client, **kwargs):
        calls.append((batch[0], kwargs["start_date"], kwargs["end_date"]))
        if len(calls) == 1:
            return [(batch[0], _make_valid_payload(batch[0], start_date=kwargs["start_date"], end_date=kwargs["end_date"]))]
        raise mod.QuotaExhaustedError("hit on chunk 2", retry_after_s=36000.0, batch=batch)

    monkeypatch.setattr(mod, "fetch_weather_batch", _ok_c1_fail_c2)
    assert mod.main(["--batch-size", "1", "--max-districts", "1", "--chunk-spacing", "0"]) == 2
    assert not mod.district_cache_path("Chengalpattu", cache_dir).exists()
    m2 = json.loads((cache_dir / mod.MANIFEST_FILENAME).read_text(encoding="utf-8"))
    assert m2["chunk_progress"]["Chengalpattu"]["completed_chunks"] == [1]

    # Run 3: Resume -> must NOT refetch chunk 1, fetches ONLY chunk 2, publishes atomic final cache
    calls.clear()

    def _ok_only_c2(batch, _client, **kwargs):
        calls.append((batch[0], kwargs["start_date"], kwargs["end_date"]))
        return [(batch[0], _make_valid_payload(batch[0], start_date=kwargs["start_date"], end_date=kwargs["end_date"]))]

    monkeypatch.setattr(mod, "fetch_weather_batch", _ok_only_c2)
    assert mod.main(["--batch-size", "1", "--max-districts", "1", "--chunk-spacing", "0"]) == 0
    assert len(calls) == 1
    assert calls[0][0] == "Chengalpattu"
    assert calls[0][1] == mod.build_date_chunks()[1][0]
    assert mod.district_cache_path("Chengalpattu", cache_dir).exists()
    assert not mod.district_cache_path("Chengalpattu", cache_dir).with_suffix(".json.tmp").exists()
    m3 = json.loads((cache_dir / mod.MANIFEST_FILENAME).read_text(encoding="utf-8"))
    assert m3["summary"]["valid_cached"] == 2
    assert "Chengalpattu" not in m3["chunk_progress"]
