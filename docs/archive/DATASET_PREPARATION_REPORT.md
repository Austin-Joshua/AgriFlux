# Dataset Preparation Report — AgriFlux Phase 06

**Classification:** `PASS`

## Track A — Paddy Disease Splits (`Backend/ml/artifacts/splits/`)

- Source: `Data/datasets/paddy-doctor/raw/train_images/` (`10,407` images)
- Script: `Backend/ml/disease/prepare_dataset.py` (seed `42`, stratified, exact SHA-256 deduplication)
- Valid unique images: `10,333` (`74` exact duplicates rejected, `0` corrupt)
- Splits: `train=7,233` (`70%`), `val=1,550` (`15%`), `test=1,550` (`15%`)
- Per-class counts verified:
  - `bacterial_leaf_blight`: `330 / 70 / 71` (`471`)
  - `bacterial_leaf_streak`: `266 / 57 / 57` (`380`)
  - `bacterial_panicle_blight`: `235 / 50 / 51` (`336`)
  - `blast`: `1,210 / 259 / 259` (`1,728`)
  - `brown_spot`: `667 / 143 / 143` (`953`)
  - `dead_heart`: `1,000 / 215 / 214` (`1,429`)
  - `downy_mildew`: `433 / 93 / 92` (`618`)
  - `hispa`: `1,112 / 238 / 239` (`1,589`)
  - `normal`: `1,224 / 263 / 262` (`1,749`)
  - `tungro`: `756 / 162 / 162` (`1,080`)
- Preprocessing contract: RGB, train `RandomResizedCrop(224, scale=(0.8,1.0))` + flips + `ColorJitter`; eval `Resize(256)` + `CenterCrop(224)` + ImageNet normalization (`mean=[0.485,0.456,0.406]`, `std=[0.229,0.224,0.225]`).

## Track B — Rice Yield Training Dataset (`Data/datasets/yield/processed/yield_weather_training_dataset.csv`)

- **APY Normalization:** `Backend/ml/yield_model/prepare_apy_dataset.py` (regime-aware boundary crosswalk via `district_history.json`).
- **Weather Aggregation & Strict Join:** `Backend/ml/yield_model/weather_integration.py` + `Backend/ml/yield_model/train_yield_models.py` (Indian agricultural year: June `Y` – May `Y+1` → `year_start = Y`).
- **Join Key:** `(district, year_start)` with `validate="many_to_one"`, `crop=Rice`, `season=Whole Year`.
- **Join Results (`join_quality_report.json`):**
  - `required_districts=38`, `covered_districts=38`
  - `apy_rows=795`, `joined_rows=795`, `unmatched_apy_rows=0`
  - `unmatched_weather_district_years=193` (matches `189` empty + `4` partial APY cells exactly)
  - `null_weather_cells_after_join=0`, `duplicate_weather_keys=0`
  - `training_ready=true`
- **Features:**
  - **5 APY lag features (strictly shifted prior years within `feature_regime_id`):** `lag1_yield_t_ha`, `lag2_yield_t_ha`, `rolling3y_mean_yield`, `previous_year_yield_change`, `district_historical_mean`
  - **8 ERA5 weather features (`June Y–May Y+1`):** `total_rain_mm`, `mean_temp_c`, `max_temp_p95_c`, `min_temp_mean_c`, `total_et0_mm`, `mean_rh_pct`, `hot_days_gt_35c` (`t_max > 35°C`), `rainy_days` (`rain > 1.0 mm`)
  - **1 categorical identifier:** `district` (One-Hot encoded strictly inside Train pipeline)
- **Leakage Prevention Verified:**
  - Excluded same-year columns: `area_ha`, `production_tonnes`, `calculated_yield_t_ha`, `yield_diff_t_ha`.
  - Chronological non-overlapping splits verified programmatically: `Train 1997–2016 (589)`, `Val 2017–2019 (93)`, `Test 2020–2022 (113)`.
  - `SimpleImputer(strategy="median")`, `StandardScaler`, and `OneHotEncoder(handle_unknown="ignore")` fitted **strictly on Train**.
  - **Note on forecasting scenario:** Weather features cover the full agricultural year (`June–May`), representing **end-of-season / retrospective yield estimation**; `lag_only` features represent **pre-season forecasting**.
