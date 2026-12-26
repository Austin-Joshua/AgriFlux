# AgriFlux — ML Model Evaluation Report (`ML_MODEL_EVALUATION_REPORT.md`)

**Audit Date:** `2026-12-26` · All metrics verified directly from stored JSON reports and artifacts.

## 1. Disease Champion — `efficientnet_b0-paddy-v1` (**PRODUCTION READY**)

- **Artifact SHA-256 verification:**
  - `disease_model.onnx` (`16,589,328` B): `fe824d57fad1213806dad69204990b3992abf1792719b06965ec879f21e0bc88` (**EXACT MATCH** vs `disease_model.onnx.json` `onnx_sha256`).
  - `disease_model.safetensors` (`16,284,800` B): `e2f378c3142ba509f297dbdd8790c355523f33a174afa613d8e03b603e0abdb8` (**EXACT MATCH** vs `disease_model.onnx.json` `source_safetensors_sha256`).
- **Class ordering identical (ONNX vs Safetensors):** `true` (`10` classes).
- **Held-out test (`n=1,550`, `eval_report.json`):**
  - `accuracy`: **`0.9484`** (`94.84%`)
  - `macro_precision`: `0.9365` · `macro_recall`: `0.9523` · `macro_f1`: **`0.9437`** (`94.37%`)
- **Calibration (`champion_calibration_and_smoke.json`, `T=1.1625`):**
  - Uncalibrated (`T=1`): `ECE=0.0112` · `Brier=0.0747` · `NLL=0.1619`
  - Calibrated (`T=1.1625`): **`ECE=0.0088`** · `Brier=0.0745` · `NLL=0.1595`
- **Selective prediction (`threshold=0.70`):** `1,459` accepted (`94.13%` coverage), `91` inconclusive, **selective accuracy `97.53%`**.
- **PyTorch vs ONNX parity check:** **NOT EXECUTED LOCALLY** (`onnxruntime` is not installed in local `Backend/ml/.venv`; runs in `Dockerfile.onnx` on Render).

## 2. Rice Yield Candidate — `random_forest__lag_only` (**RESEARCH / EXPERIMENTAL**)

- **Artifact SHA-256:** `yield_model.joblib` (`1,030,772` B) — **`shaMatch: true`**.
- **Chronological splits:** Train `1997–2016` (`n=589`) · Val `2017–2019` (`n=93`) · Test `2020–2022` (`n=113`).
- **Features (`feature_schema.json`):** `lag1_yield_t_ha`, `lag2_yield_t_ha`, `rolling3y_mean_yield`, `previous_year_yield_change`, `district_historical_mean`, `district` (categorical).
- **Forbidden same-year columns excluded:** `area_ha`, `calculated_yield_t_ha`, `production_tonnes`, `yield_diff_t_ha`.
- **Target:** `reported_yield_t_ha`.

| Model | Val MAE | Val RMSE | Val R² | Test MAE | Test RMSE | Test R² | Selected |
|---|---:|---:|---:|---:|---:|---:|---|
| `baseline_global_mean` | 0.8555 | 1.0904 | -0.2142 | 0.5505 | 0.7378 | -0.0524 | |
| `baseline_district_mean` | 0.6659 | 0.7653 | 0.4019 | 0.4213 | 0.5884 | 0.3307 | |
| `baseline_prev_year_persistence` | 0.6788 | 0.9630 | 0.0530 | 0.4031 | 0.5852 | 0.3379 | |
| **`random_forest__lag_only`** | **0.4984** | **0.6374** | **0.5851** | **0.3878** | **0.5449** | **0.4260** | **YES** |
| `ridge__lag_only` | 0.5382 | 0.6603 | 0.5547 | 0.3728 | 0.5632 | 0.3867 | |
| `gradient_boosting__lag_only` | 0.5268 | 0.6904 | 0.5132 | 0.4006 | 0.5608 | 0.3919 | |
| `ridge__combined` | 0.5749 | 0.6934 | 0.5090 | 0.3504 | 0.5486 | 0.4182 | |
| `gradient_boosting__combined` | 0.6246 | 0.7625 | 0.4062 | 0.4021 | 0.5607 | 0.3921 | |
| `random_forest__combined` | 0.6258 | 0.7670 | 0.3993 | 0.3757 | 0.5421 | 0.4319 | |
| `ridge__weather_only` | 0.7891 | 0.9071 | 0.1598 | 0.5107 | 0.6550 | 0.1705 | |
| `random_forest__weather_only` | 0.7559 | 0.9110 | 0.1525 | 0.4118 | 0.5734 | 0.3642 | |
| `gradient_boosting__weather_only` | 0.8139 | 0.9417 | 0.0943 | 0.4188 | 0.5808 | 0.3479 | |

- **Why weather features are excluded from champion:** Whole-year weather degraded Validation RMSE across all 3 model families vs `lag_only`.
- **District robustness (`district_validation_matrix.json`):** `31` sufficient · `6` sparse (`3` rows each) · `1` low-area advisory (`Chennai`, `2` rows, `max_area_ha=246.0`). Out-of-range predictions: `0` (`[1.164, 4.811]` t/ha).
