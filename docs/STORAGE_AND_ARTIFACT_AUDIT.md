# AgriFlux — Storage, Artifacts & Database Audit (`STORAGE_AND_ARTIFACT_AUDIT.md`)

## 1. Local Repository Footprint (Excluding `node_modules`, `.git`, `.venv`, `dist`)

| Directory | Files | Primary Contents |
|---|---:|---|
| `Data/` | 13,974 | Git-ignored Paddy Doctor JPGs (`1,046 MB`) + Open-Meteo cache (`30 MB`) + APY `.xls` |
| `Backend/` | 178 | Express TS API + FastAPI ML service + local ML artifacts |
| `Frontend/` | 138 (before cleanup) | React/TS/Vite app + static imagery + scheme logos |
| `Database/Models/` | 30 | Shared Mongoose schemas |
| `docs/` | 24 + 10 | Canonical docs & historical milestone reports |
| `reports/` | 7 | Historical QA / Quantex reports |

## 2. Largest Local Artifacts (All Git-Ignored After `.gitignore` Update)

| Size | Path |
|---:|---|
| 15.82 MB | `Backend/ml/artifacts/disease_model.onnx` |
| 15.62 MB | `Backend/ml/artifacts/efficientnet_b0/disease_model.pt` |
| 15.62 MB | `Backend/ml/artifacts/disease_model.pt` |
| 15.53 MB | `Backend/ml/artifacts/disease_model.safetensors` |
| 5.96 MB | `Backend/ml/artifacts/mobilenet_v3_small/disease_model.pt` |
| 2.09 MB | `Backend/ml/artifacts/splits/train.json` |
| 0.98 MB | `Backend/ml/artifacts/candidates/rice-yield-v1/yield_model.joblib` |

## 3. `.gitignore` Hardening Applied

Added the following rules to [`.gitignore`](../.gitignore):
- `__pycache__/`
- `*.py[cod]`
- `.pytest_cache/`
- `.ruff_cache/`
- `Backend/ml/artifacts/`
- `*.safetensors`
- `*.joblib`

## 4. Tracked `.pyc` Cleanup Applied (Index-Only)

All **16** legacy tracked compiled Python bytecode files under `Backend/ml/**/__pycache__/` were untracked using `git rm --cached` (local files preserved on disk; no commit executed). Combined with the new `__pycache__/` and `*.py[cod]` rules in `.gitignore`, Python bytecode will no longer pollute Git status.

## 4b. DES APY Supplemental Raw Export

- Primary raw source: `Data/datasets/yield/raw/apy_query_report.xls` (`178,892` B, SHA-256 `a25838c65f40d66ab010a890eab99ce4273cb0ea973f7c02650b77064cfdaa45`)
- Supplemental copy: `Data/datasets/yield/raw/des_apy_tamil_nadu_rice_whole_year_1997_1998_to_2022_2023_2026-12-26.xls` (`178,892` B, identical SHA-256 — preserved as reproducible duplicate export).
- Provenance sidecar: `Data/datasets/yield/metadata/des_apy_provenance.json` (`crop_rice` & `season_whole_year` remain `user_confirmed`).

## 5. Mongoose Models Inventory (30 Collections — Read-Only Audit, Zero DB Writes)

`ActuatorCommand`, `BlockchainBlock`, `Consultation`, `Conversation`, `CropProductionStatistic`, `CultivationCycle`, `Device`, `DiseaseAssessment`, `EquipmentListing`, `EquipmentRentalRequest`, `Farm`, `FarmActivity`, `FarmExpense`, `Field`, `FieldRecommendation`, `HarvestRevenue`, `HistoricalWeather`, `InventoryItem`, `IoTAggregate`, `IoTReading`, `MarketPrice`, `MarketplaceListing`, `MarketplaceOrderRequest`, `PredictionRecord`, `Report`, `SatelliteObservation`, `ScheduledJob`, `SmartAlert`, `SoilObservation`, `User`.

> No production MongoDB deletes, drops, or migrations were executed.
