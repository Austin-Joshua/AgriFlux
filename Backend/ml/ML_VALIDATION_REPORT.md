# AgriFlux ML Validation Report (Phase 06.2)

## 1. Disease Champion (`efficientnet_b0-paddy-v1`)

- **Architecture:** `efficientnet_b0` (10 paddy classes, exact ordering preserved)
- **Temperature Calibration:** `1.1625`
- **Selective Prediction Threshold:** `0.70`
- **Best Validation Accuracy / Macro F1:** `0.9542` / `0.9537` (`train=7,233`, `val=1,550`)
- **CPU Inference Benchmark (Safetensors, local Windows CPU):**
  - Load time: `197.6 ms`
  - Warm latency (10 runs, real `480×640` paddy image): **median `86.4 ms`**, **p95 `116.6 ms`**
  - Output: `normal` (`0.9981`)
- **ONNX Runtime Check in local `.venv`:** Skipped (`onnxruntime` not installed in local CUDA `.venv`; production container uses `Backend/ml/Dockerfile.onnx` with `onnxruntime==1.32.0`).
- **Python Test Suite (`Backend/ml/tests`):** **`89 passed, 0 failed, 2 warnings`** (24.77s).

## 2. Express-to-FastAPI & Backend Verification

- **Backend `npm run lint` (`eslint . --max-warnings 0`):** PASS (`0` errors, `0` warnings).
- **Backend `npm run build` (`tsc`):** PASS.
- **Backend `npm test`:** **`231 / 232` passed (`99.6%`)**.
  - Single failure: **Suite 26** (`ok(readiness.weatherCacheCount < 38)`), a **stale assertion** written before Virudhunagar completed **38/38** weather caches in Phase 06.
- **MongoDB Read-Only QA Audit (`diseaseassessments`):** `total=2`, `real=0`, `qa=2` (from prior explicit `qa_test` smoke tests; zero real farmer diagnoses affected; no records deleted).

## 3. Rice Yield Candidate (`random_forest__lag_only`, `tn-rice-yield-v1`)

**Status:** **NOT promoted / API disabled.**

- **Chronological Splits:** Train `1997–2016` (`n=589`), Val `2017–2019` (`n=93`), Test `2020–2022` (`n=113`)
- **Validation Metrics:** `MAE=0.4984 t/ha`, `RMSE=0.6374 t/ha`, `R²=0.5851`
- **Test Metrics:** `MAE=0.3878 t/ha`, `RMSE=0.5449 t/ha`, `R²=0.4260`
- **38-District Validation Matrix** (saved to `Backend/ml/artifacts/candidates/rice-yield-v1/district_validation_matrix.json`):
  - Total districts: **`38`** (`795` valid feature rows; observed `yield_reported_t_ha` range `[0.000, 9.890] t/ha`).
  - **`31` sufficient**, **`6` sparse** (newly bifurcated: `Chengalpattu`, `Kallakurichi`, `Mayiladuthurai`, `Ranipet`, `Tenkasi`, `Tirupathur` — 3 complete rows each, unseen in train `<=2016`), **`1` low-area advisory** (`Chennai` — `2` complete rows, `max_area_ha=246.0 < 250 ha`, unseen in train `<=2016`).
  - Prediction range across all `795` rows: `[1.164, 4.811] t/ha` (`0` out-of-range, `0` negative).
  - Unseen district smoke test: `3.250 t/ha` (no crash).
  - Missing `lag1`/`lag2` smoke test: `3.325 t/ha` (no crash).
- **Why Yield API Remains Disabled:** Whole-year weather features did not improve validation RMSE over `lag_only`. Season-specific DES APY records (Kharif/Rabi) and season-aligned weather aggregation are still required before activating a public prediction API.

## 4. Production Deployment Status

- **Local verification:** PASS (code, unit tests, CPU benchmark, 38-district matrix).
- **Production deployment:** **LIVE / VERIFIED** on Render Free Web Service (`https://agriflux-ml.onrender.com`) with `Dockerfile.onnx`, `X-ML-API-Key` auth, and verified SHA-256 digests. Phase 06.3 local hardening (pre-validation auth middleware + `/ready` `integrityVerified` gate) awaits release approval.
