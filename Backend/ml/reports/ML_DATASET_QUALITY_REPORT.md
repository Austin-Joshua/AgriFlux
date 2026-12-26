# AgriFlux — ML Dataset Quality Report (`ML_DATASET_QUALITY_REPORT.md`)

**Audit Date:** `2026-12-26` · Original datasets untouched.

## 1. Paddy Doctor Disease Dataset (`Data/datasets/paddy-doctor/`)

- **Files:** `13,880` JPG images (`1,046.00 MB`, git-ignored).
- **Split (stratified, deduplicated):** `train=7,233` · `val=1,550` · `test=1,550` (10 classes).
- **Classes (exact index order `0..9`):** `bacterial_leaf_blight`, `bacterial_leaf_streak`, `bacterial_panicle_blight`, `blast`, `brown_spot`, `dead_heart`, `downy_mildew`, `hispa`, `normal`, `tungro`.
- **Suitability:** Suitable for controlled paddy leaf disease classification; not full out-of-distribution detection (explicitly disclosed in API `limitations`).

## 2. Open-Meteo Historical Weather Cache (`Data/datasets/yield/weather_cache/`)

- **Files verified:** **`38 / 38`** district JSONs (`*_1997_2023.json`).
- **SHA-256 vs `model_metadata.json`:** **`38 / 38` matches**, `0` mismatches.
- **Total daily rows:** **`360,848`** (`9,496` days × `38` districts, `1997-06-01` → `2023-05-31`).
- **Data quality:** `date_issues=0`, `bad_vals=0` (zero nulls, duplicates, or non-finite values across all 6 required variables).
- **Join quality (`join_quality_report.json`):** `795 / 795` APY rows matched (`0` unmatched, `0` null weather cells, `0` duplicate keys, `training_ready=true`).

## 3. DES APY Yield Dataset (`Data/datasets/yield/raw/`)

- **Primary raw file:** `apy_query_report.xls` (`178,892` B, SHA-256 `a25838c65f40d66ab010a890eab99ce4273cb0ea973f7c02650b77064cfdaa45`).
- **Supplemental export:** `des_apy_tamil_nadu_rice_whole_year_1997_1998_to_2022_2023_2026-12-26.xls` (`178,892` B, **100% byte-identical SHA-256** — reproducible duplicate export; no retraining triggered).
- **Format finding:** HTML table exported with `.xls` extension (`40` `<tr>` rows: `2` header rows + `38` district rows; `26` years `1997 - 1998` → `2022 - 2023`; `81` columns/row).
- **Embedded filter audit:** `Tamil Nadu=true`, `Rice=false`, `Whole Year=false` → retained as `selection_provenance: "user_confirmed"` in `Data/datasets/yield/metadata/des_apy_provenance.json`.
- **Completeness (`988` district-year grid cells):** `795` complete numeric · `4` partial · `189` empty (not converted to zero).
- **Training integration:** **Yes** — consumed by `prepare_apy_dataset.py` → `train.csv` (`589`), `val.csv` (`93`), `test.csv` (`113`); `0` forbidden same-year predictors present.

## 4. Missing-Value & Imputation Policy

- **Blank DES cells (`189`):** Structural/historical gaps (e.g., bifurcated districts pre-creation); preserved as missing, **never filled with zero or future years**.
- **Low-area / sparse districts:** `6` post-2019 districts have `3` complete rows each (`Chengalpattu`, `Kallakurichi`, `Mayiladuthurai`, `Ranipet`, `Tenkasi`, `Tirupathur`); `Chennai` has `2` complete rows (`max_area_ha=246.0`, `2020-21: 0.0 t/ha` outlier).
- **Whole-year vs seasonal:** Whole-year DES APY data is **never** split or relabeled into Kharif/Rabi seasons.
