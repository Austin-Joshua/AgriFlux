# AgriFlux — Yield Data Audit (`YIELD_DATA_AUDIT.md`)

**Audit Date:** 2026-12-28  
**Independent Re-verification:** Read directly from `Data/datasets/yield/processed/apy_observations.csv`, `apy_quality_report.json`, and `Data/datasets/yield/metadata/des_apy_provenance.json`.

## 1. Reconciliation Summary (Confirmed)
| Metric | Value |
|---|---|
| Source raw file | `Data/datasets/yield/raw/apy_query_report.xls` (`178,892` bytes, SHA-256 `a25838c6...daa45`, HTML table exported as `.xls`) |
| Duplicate supplemental export | `Data/datasets/yield/raw/des_apy_tamil_nadu_rice_whole_year_1997_1998_to_2022_2023_2026-12-26.xls` (byte-identical) |
| Unique Tamil Nadu districts | **38** |
| Agricultural years | **26** (`1997-98` through `2022-23`, June–May) |
| Total grid cells | **988** (`38 × 26`) |
| Complete observations | **795** (`786` normal + `9` extreme yield preserved) |
| Partial observations | **4** |
| Empty observations | **189** |
| Invalid / duplicate keys | **0 / 0** |
| Yield internal consistency (`|reported − prod/area|`) | Max diff **`0.005 t/ha`** across all `795` complete rows (2-decimal rounding only) |

## 2. Provenance Verdict — **CONDITIONALLY READY**
- `embedded_in_raw_file.state_tamil_nadu`: `true`
- `embedded_in_raw_file.crop_rice`: **`false`**
- `embedded_in_raw_file.season_whole_year`: **`false`**
- `embedded_in_raw_file.filter_summary_header`: **`false`**
- Crop (`Rice`) and Season (`Whole Year`) rely on `user_confirmed` metadata (`des_apy_provenance.json`). Until an official DES export or screenshot with visible filter headers is archived, the dataset remains **CONDITIONALLY READY** for modeling and **must not** be represented as independently header-verified.

## 3. Notable Anomalies Preserved
- **Zero-production row (`1`):** Chennai `2020-21` (`108 ha`, `0 t`, `0.0 t/ha`).
- **Extreme yield rows (`9`, outside `[0.5, 6.5] t/ha`):** e.g., Coimbatore `2008-09` (`9.89 t/ha`), Perambalur `2008-09` (`9.18 t/ha`), Ramanathapuram `2003-04` (`0.17 t/ha`), `2007-08` (`0.24 t/ha`).
- **District splits:** Handled via `feature_regime_id` resets rather than silently merging parent/child districts.
