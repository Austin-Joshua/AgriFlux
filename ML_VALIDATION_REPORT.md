# AgriFlux — ML Validation Report (`ML_VALIDATION_REPORT.md`)

**Audit Date:** 2026-12-28  
**Branch:** `fix/smoke-review-socket-soil-errors` (`7aa57b78`)

## 1. Automated Python ML Test Suite
Command executed:
```powershell
cd Backend\ml
.\.venv\Scripts\python.exe -m pytest -q
```
Result: **`104 passed, 2 warnings in 46.95s`** (exit code `0`).
Warnings:
1. `StarletteDeprecationWarning` for `httpx` with `starlette.testclient`.
2. Intentional `PIL.Image.DecompressionBombWarning` inside `tests/test_disease_hardening.py::test_rejects_image_bomb`.

## 2. Paddy Disease Inference Validation

### 2.1 Held-Out Test Metrics (Existing Verified Artifact `eval_report.json` & `champion_calibration_and_smoke.json`)
- Dataset: Paddy Doctor (`10,333` unique images, seed `42`, `0` train/val/test overlap).
- Splits: `train = 7,233`, `val = 1,550`, `test = 1,550`.
- Held-out test (`1,550`): **Accuracy `94.84%`**, **Macro Precision `93.65%`**, **Macro Recall `95.23%`**, **Macro F1 `94.37%`**.
- Temperature calibration (`T = 1.1625`): ECE `0.0112 → 0.0088`, Brier `0.0747 → 0.0745`, NLL `0.1619 → 0.1595`.
- Threshold `0.70` selective stats: `1,459` accepted (`94.13%` coverage), `91` marked `inconclusive`, selective accuracy **`97.53%`**.

### 2.2 Live Local FastAPI Service Checks (2026-12-28)
1. **PyTorch Safetensors (`service/app.py`, `ML_ENV=production`):**
   - `GET /ready`: **`200`** in `6070.0 ms` (cold start model load + SHA-256 verification), `integrityVerified: true`, `modelVersion: "efficientnet_b0-paddy-v1"`.
   - `POST /predict/disease` on real held-out Paddy Doctor sample (`splits/test.json[0]`): **`200`** in `438.3 ms` (CPU), `true=normal`, `pred=normal`, `confidence=0.9981`, `modelVersion="efficientnet_b0-paddy-v1"`.
2. **ONNX Runtime (`service/onnx_app.py`, `ML_ENV=production`):**
   - Local `.venv` lacks `onnxruntime`, so `_try_load_model()` failed closed with `No module named 'onnxruntime'`.
   - `GET /ready`: **`503`** (`Service is not ready for inference.`).
   - `POST /predict/disease` with valid auth (no runtime): **`503`** (zero fake fallback).
   - `POST /predict/disease` without `X-ML-API-Key` and without file: **`401`** before body validation.
   - `POST /predict/disease` corrupt JPEG (`\xff\xd8\xffCORRUPT`): **`400`**.
   - `POST /predict/disease` unsupported MIME (`text/plain`): **`415`**.
   - Peak Python traced heap: `4.6 MB` (`tracemalloc`).

### 2.3 Live Remote ML Service Probe (2026-12-28)
- `ML_SERVICE_URL` is configured in local `Backend/.env`.
- Direct local probe returned `fetch failed` for `/health` and `/ready` (service not reachable from this workstation — likely local loopback `:8001` not running; secret URL intentionally not printed). **Live remote Render ML cold-start remains NOT re-verified in this session.**

## 3. Historical Note on Earlier `modelVersion: "unknown"`
`champion_calibration_and_smoke.json` (dated `2026-12-26`) recorded `"modelVersion": "unknown"` on an earlier run. Direct inspection and live execution on `2026-12-28` confirmed **both** `service/app.py` and `service/onnx_app.py` now map `meta.get("model_version", "unknown")` to `modelVersion`, and live `service/app.py` returns `"efficientnet_b0-paddy-v1"`.

## 4. Backend → ML Integration Contract
- `Backend/src/controllers/disease.controller.ts` validates image MIME type, size (`<= 10 MB`), and magic bytes (JPEG/PNG/WebP), uses `env.ML_SERVICE_TIMEOUT_MS` (default `55000 ms` on `main` / PR #5) to accommodate cold starts, forwards `X-ML-API-Key`, and gracefully returns `503`/`504` when ML is unavailable.
- Limitations array is explicitly returned on every disease response stating that softmax scores are NOT guaranteed diagnostic certainty and recommending agronomist verification before applying pesticides.

## 5. Yield Prediction Validation Summary
- `tn-rice-yield-v1` (`random_forest__lag_only`) is **NOT** served in production; see `YIELD_MODEL_EVALUATION.md` for full chronological split metrics and baseline comparison.
- Production `POST /api/ai/predict-yield` continues to serve the transparent empirical estimator (`isMachineLearningValidated: false`).
