# AgriFlux — Yield Model Evaluation (`YIELD_MODEL_EVALUATION.md`)

**Audit Date:** 2026-12-28  
**Source Artifact:** `Backend/ml/artifacts/candidates/rice-yield-v1/evaluation_report.json` (`tn-rice-yield-v1`, SHA-256 `B64020FDB252E1F95409616906C59FD19A5A899CF549BAF548E824BCDED00DFF`).

## 1. Chronological Split & Selection Rule
- **Train (`1997–2016`):** `n = 589`
- **Validation (`2017–2019`):** `n = 93` (selection rule: lowest Validation RMSE; tie-breaker: Validation MAE)
- **Held-out Test (`2020–2022`):** `n = 113` (NOT used for tuning or selection)
- **Note:** `xgboost` is not installed in `Backend/ml/.venv`; evaluated `Ridge`, `RandomForestRegressor`, and `GradientBoostingRegressor` alongside 3 baselines.

## 2. Full Model Comparison Table (Verified from JSON)

| Model | Val RMSE (t/ha) | Val MAE (t/ha) | Val R² | Test RMSE (t/ha) | Test MAE (t/ha) | Test R² | Selected |
|---|---:|---:|---:|---:|---:|---:|:---:|
| `baseline_global_mean` | 1.0904 | 0.8555 | -0.2142 | 0.7378 | 0.5505 | -0.0524 | — |
| `baseline_district_mean` | 0.7653 | 0.6659 | 0.4019 | 0.5884 | 0.4213 | 0.3307 | — |
| `baseline_prev_year_persistence` | 0.9630 | 0.6788 | 0.0530 | 0.5852 | 0.4031 | 0.3379 | — |
| **`random_forest__lag_only`** | **0.6374** | **0.4984** | **0.5851** | **0.5449** | **0.3878** | **0.4260** | **CHAMPION (Candidate)** |
| `ridge__lag_only` | 0.6603 | 0.5382 | 0.5547 | 0.5632 | 0.3728 | 0.3867 | — |
| `gradient_boosting__lag_only` | 0.6904 | 0.5268 | 0.5132 | 0.5608 | 0.4006 | 0.3919 | — |
| `ridge__combined` | 0.6934 | 0.5749 | 0.5090 | 0.5486 | 0.3504 | 0.4182 | — |
| `gradient_boosting__combined` | 0.7625 | 0.6246 | 0.4062 | 0.5607 | 0.4021 | 0.3921 | — |
| `random_forest__combined` | 0.7670 | 0.6258 | 0.3993 | 0.5421 | 0.3757 | 0.4319 | — |
| `ridge__weather_only` | 0.9071 | 0.7891 | 0.1598 | 0.6550 | 0.5107 | 0.1705 | — |
| `random_forest__weather_only` | 0.9110 | 0.7559 | 0.1525 | 0.5734 | 0.4118 | 0.3642 | — |
| `gradient_boosting__weather_only` | 0.9417 | 0.8139 | 0.0943 | 0.5808 | 0.4188 | 0.3479 | — |

## 3. Interpretation & Generalization Limits
- **Winner:** `random_forest__lag_only` (`n_estimators=300, max_depth=4, min_samples_leaf=4, random_state=42`) beats both `baseline_district_mean` (`-0.0435 t/ha` test RMSE) and `baseline_prev_year_persistence` (`-0.0403 t/ha` test RMSE).
- **Train vs Val vs Test:** `train RMSE 0.7265 / R² 0.5440`, `val RMSE 0.6374 / R² 0.5851`, `test RMSE 0.5449 / R² 0.4260` (lower recent variance keeps RMSE down, while R² drops on held-out years — honest generalization gap).
- **Weather signal:** Annual district-level ERA5 weather alone (`R² 0.17–0.36` test, `0.09–0.16` val) does not generalize well across seasonal rice crops, likely because Whole-Year aggregation blurs Kuruvai/Samba/Thaladi crop calendars and irrigation canal releases are unmodeled.
