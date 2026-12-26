# ML Data Inventory — AgriFlux Phase 06

**Generated:** `2026-12-26` (Asia/Kolkata)  
**Git Branch / HEAD:** `main` @ `df3f65d644d4f57afc30cddbc4f40b30ab9d5d65` (`0` staged files)  
**Environment:** Python `3.12.1` (`Backend/ml/.venv`), PyTorch `2.14.1+cu126`, Torchvision `0.29.1+cu126`, Safetensors `0.8.0`, Scikit-learn `1.10.0`, Pandas `3.1.2`, NumPy `2.5.5`, Pillow `13.0.0`, FastAPI `0.168.4`, Uvicorn `0.58.0`, Requests `2.34.2`  
**Hardware:** `NVIDIA T550 Laptop GPU` (`4.29 GB` VRAM, `CUDA_AVAIL=True`), `493.87 GB` free disk  
**Optional packages absent in `.venv`:** `onnxruntime`, `xgboost`, `lightgbm`, `xlrd`, `openpyxl`

## Directory Status

| Directory | Status | Notes |
|---|---|---|
| `Data/datasets/paddy-doctor/raw/` | Present | `10,407` labeled `train_images`, `3,469` unlabeled `test_images`, `train.csv`, `sample_submission.csv`, `bundle.complete` |
| `Data/datasets/yield/` | Present | Raw DES APY `.xls`, processed CSV/JSON outputs, `38/38` ERA5 weather cache JSONs + `.chunks/` + `progress_manifest.json` |
| `Backend/ml/datasets/` | Absent | Not used in this repo; datasets live under `Data/datasets/` |
| `Backend/ml/training/` | Absent | Not used in this repo; training code lives under `Backend/ml/disease/` and `Backend/ml/yield_model/` |
| `Backend/ml/artifacts/` | Present | Champion disease models (`.pt`, `.safetensors`, `.onnx`), splits, metadata, calibration smoke, and new `candidates/rice-yield-v1/` |

## Raw & Processed Datasets

| Path | Type | Size | Records / Files | Coverage | Checksum / Status |
|---|---|---:|---|---|---|
| `Data/datasets/paddy-doctor/raw/train_images/` | Raw images | ~1.0 GB | `10,407` JPEGs | 10 paddy classes | `bundle.complete`; raw untouched |
| `Data/datasets/paddy-doctor/raw/test_images/` | Raw images | — | `3,469` JPEGs | Unlabeled competition split | Raw untouched |
| `Data/datasets/paddy-doctor/raw/train.csv` | Raw CSV | `335,226` B | `10,407` rows | Paddy Doctor metadata | Raw untouched |
| `Backend/ml/artifacts/splits/{train,val,test}.json` | Processed splits | `3.13 MB` total | `7,233 / 1,550 / 1,550` (`10,333` unique) | 10 classes, seed `42` | Revalidated: `0` missing, `0` corrupt, `0` SHA-256 overlap |
| `Data/datasets/yield/raw/apy_query_report.xls` | Raw HTML-XLS | `178,892` B | `38` districts × `26` years (`988` cells) | `1997-98` to `2022-23`, Tamil Nadu | SHA-256 `a25838c65f40d66ab010a890eab99ce4273cb0ea973f7c02650b77064cfdaa45` (`user_confirmed` Rice / Whole Year) |
| `Data/datasets/yield/processed/apy_observations.csv` | Processed CSV | `123,973` B | `988` rows | `38` districts × `26` years | `786` complete + `9` extreme + `4` partial + `189` empty |
| `Data/datasets/yield/processed/apy_feature_dataset.csv` | Processed CSV | `105,904` B | `795` rows | Complete observations only | Regime-aware lags, no same-year area/prod |
| `Data/datasets/yield/weather_cache/*_1997_2023.json` | Raw API cache | `16,974,490` B | `38` files × `9,496` days (`360,848` rows) | `1997-06-01` to `2023-05-31`, `38/38` TN districts | `0` missing, `0` corrupt; SHA-256 logged in manifest & `model_metadata.json` |
| `Data/datasets/yield/processed/yield_weather_training_dataset.csv` | Generated CSV | — | `795` rows | `38` districts, `1997–2022` | `0` nulls in weather features; `training_ready=true` |
| `Backend/ml/artifacts/yield_data/tn_rice_apy_long.csv` | Legacy processed | `95,835` B | `988` rows | Legacy script output | Preserved untouched |

## Existing Model Artifacts

| Artifact | Size | Status | Reproducible / Notes |
|---|---:|---|---|
| `Backend/ml/artifacts/disease_model.pt` | `16,382,787` B | Champion (legacy pickle) | `efficientnet_b0-paddy-v1`, preserved untouched |
| `Backend/ml/artifacts/disease_model.safetensors` (+ `.json`) | `16,284,800` B | Champion (safe) | Verified on CUDA, `ECE 0.0088` @ `T=1.1625`, `94.84%` test acc |
| `Backend/ml/artifacts/disease_model.onnx` (+ `.json`) | `16,589,328` B | Production CPU export | SHA-256 `FE824D57…0BC88` (opset 20); `onnxruntime` not installed in local training venv |
| `Backend/ml/artifacts/mobilenet_v3_small/disease_model.pt` | `6,248,563` B | Baseline | Val Acc `0.9303`, Val Macro F1 `0.9178` (`1,876.67 s`) |
| `Backend/ml/artifacts/candidates/rice-yield-v1/yield_model.joblib` | `1,030,772` B | New Candidate (`PASS`) | `random_forest__lag_only`, SHA-256 `b64020fd…ded00dff` |
| `Backend/ml/artifacts/candidates/paddy-disease-v2/` | Not created | `NOT STARTED` | Deferred (~49 min measured on T550; champion re-verified) |
