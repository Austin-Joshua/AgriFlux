# Yield Model Training Report — AgriFlux Phase 06

**Classification:** `PASS WITH WARNINGS` (`training_ready=true`, real 38/38 district training & evaluation executed; crop/season provenance remains `user_confirmed`).

## Pipeline & Configuration

- **Script:** `Backend/ml/yield_model/train_yield_models.py` (reuses `weather_integration.py` + `prepare_apy_dataset.py` outputs)
- **Dataset Version:** `tn-rice-apy-era5-v1` (`795` complete observations, `38` Tamil Nadu districts, `26` agricultural years `1997-98` to `2022-23`)
- **Duration:** `33.09 s` on CPU (`random_state=42`)
- **XGBoost note:** `xgboost` is not installed in `Backend/ml/.venv`; evaluated `Ridge`, `RandomForestRegressor`, and `GradientBoostingRegressor` via `scikit-learn 1.10.0`.
- **Chronological Split:**
  - **Train:** `1997–2016` (`589` rows)
  - **Validation:** `2017–2019` (`93` rows) — **used exclusively for hyperparameter tuning & model selection**
  - **Test:** `2020–2022` (`113` rows) — **evaluated once after locking the champion**

## Champion Selected Strictly on Validation

- **Champion:** `random_forest__lag_only` (`RandomForestRegressor`, `n_estimators=300`, `max_depth=4`, `min_samples_leaf=4`, `random_state=42`)
- **Features:** `lag1_yield_t_ha`, `lag2_yield_t_ha`, `rolling3y_mean_yield`, `previous_year_yield_change`, `district_historical_mean`, plus one-hot `district` (fit strictly on Train).
- **Artifact:** `Backend/ml/artifacts/candidates/rice-yield-v1/yield_model.joblib` (`1,030,772` B, SHA-256 `b64020fdb252e1f95409616906c59fd19a5a899cf549baf548e824bcded00dff`)

| Split | n | MAE (t/ha) | RMSE (t/ha) | R² |
|---|---:|---:|---:|---:|
| Train (`1997–2016`) | `589` | `0.5132` | `0.7265` | `0.5440` |
| **Val (`2017–2019`)** | `93` | **`0.4984`** | **`0.6374`** | **`0.5851`** |
| **Test (`2020–2022`)** | `113` | **`0.3878`** | **`0.5449`** | **`0.4260`** |

- Beats **all 3 baselines** on Validation and on Held-Out Test (`-0.0435 t/ha` RMSE vs district historical mean; `-0.0403 t/ha` RMSE vs previous-year persistence).
- **Reload inference smoke test:** `Ariyalur`, `2020-21` → actual `3.1000 t/ha`, predicted `4.0792 t/ha` (pipeline loads & predicts cleanly).

## Year-Wise Held-Out Test Metrics (Champion)

| Agricultural Year | n | MAE (t/ha) | RMSE (t/ha) | R² |
|---|---:|---:|---:|---:|
| `2020-21` | `38` | `0.5593` | `0.7810` | `0.2662` |
| `2021-22` | `37` | `0.3412` | `0.4056` | `0.3894` |
| `2022-23` | `38` | `0.2617` | `0.3358` | `0.7335` |

## District-Wise Held-Out Test Performance (Weakest 5 vs Best 5)

| Rank | District | n | Mean Actual (t/ha) | Mean Pred (t/ha) | MAE (t/ha) |
|---|---|---:|---:|---:|---:|
| Weakest 1 | **Chennai** (urban, `2020-21` = `0.0 t/ha`) | `2` | `1.4700` | `2.8333` | **`2.0115`** |
| Weakest 2 | Namakkal | `3` | `4.5600` | `4.2786` | `0.6290` |
| Weakest 3 | Thanjavur | `3` | `3.5133` | `3.6035` | `0.5885` |
| Weakest 4 | Ramanathapuram | `3` | `1.9333` | `1.8432` | `0.5807` |
| Weakest 5 | Pudukkottai | `3` | `2.9167` | `2.7020` | `0.5594` |
| Best 5 | Madurai | `3` | `3.8867` | `4.1111` | `0.2244` |
| Best 4 | The Nilgiris | `3` | `4.0867` | `4.1509` | `0.2055` |
| Best 3 | Virudhunagar | `3` | `3.2700` | `3.2641` | `0.1919` |
| Best 2 | Mayiladuthurai | `3` | `3.3067` | `3.3510` | `0.1430` |

## Scientific Note on Weather Features

On **Validation (`2017–2019`)**, `lag_only` outperformed `combined` because June–May annual ERA5 aggregates blur monsoon timing (SW vs NE monsoon / Kuruvai vs Samba rice) and `2017–2018` contained drought outliers. On **Test (`2020–2022`)**, `random_forest__combined` (`RMSE 0.5421`, `R² 0.4319`) and `ridge__combined` (`MAE 0.3504`) were slightly better — champion was **NOT** switched using Test results. Upgrading to **season-split DES APY exports (`Kharif`/`Rabi`) + seasonal monsoon weather windows** is the highest-leverage next improvement.

## Candidate Artifact Files (`Backend/ml/artifacts/candidates/rice-yield-v1/`)

- `yield_model.joblib` (`1,030,772` B)
- `evaluation_report.json` (`15,051` B)
- `feature_schema.json` (`1,071` B)
- `join_quality_report.json` (`3,235` B)
- `model_metadata.json` (`4,172` B)
