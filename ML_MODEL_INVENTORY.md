# AgriFlux — ML Model Inventory (`ML_MODEL_INVENTORY.md`)

**Audit Date:** 2026-12-28  
**Branch:** `fix/smoke-review-socket-soil-errors` (`7aa57b78`)  
**Verification Mode:** Local file inspection, SHA-256 verification, Python 3.12 `.venv` (`104/104` pytest), and live FastAPI `TestClient` checks.

## 1. Model Artifacts Inventory

| Artifact Path | Format | Size (bytes) | SHA-256 (verified 2026-12-28) | Purpose | Production Status |
|---|---|---|---|---|---|
| `Backend/ml/artifacts/disease_model.onnx` | ONNX (opset 20) | 16,589,328 | `FE824D57FAD1213806DAD69204990B3992ABF1792719B06965EC879F21E0BC88` | Paddy leaf disease classifier (`efficientnet_b0-paddy-v1`), CPU runtime | **Primary Production Candidate (`Dockerfile.onnx`)** — matches `disease_model.onnx.json` |
| `Backend/ml/artifacts/disease_model.onnx.json` | JSON sidecar | 1,454 | `3A0F72A992D6F663B4792269A4F761EF8E5BCE0F823A167242FA514E89A66770` | Preprocessing, class map (10 classes), `T=1.1625`, threshold `0.70`, source hashes | **Matches** |
| `Backend/ml/artifacts/disease_model.safetensors` | Safetensors | 16,284,800 | `E2F378C3142BA509F297DBDD8790C355523F33A174AFA613D8E03B603E0ABDB8` | Safe PyTorch weight export (`efficientnet_b0-paddy-v1`) | **Verified Locally (`PT_READY: 200`, `integrityVerified: true`)** |
| `Backend/ml/artifacts/disease_model.safetensors.json` | JSON sidecar | 1,088 | `E7A9021E92EBB3B5075477C514EC788A370A190A865ACE5B8E9353BE42550C9A` | Metadata & source checkpoint hash | **Matches** |
| `Backend/ml/artifacts/disease_model.pt` | PyTorch `.pt` | 16,382,787 | `F34D6986FE571913A114C106CE2B370B430F9EDA0D00A47A04CBBE740366F788` | Source EfficientNet-B0 training checkpoint | Archive / export source only (not loaded by `onnx_app.py`) |
| `Backend/ml/artifacts/efficientnet_b0/disease_model.pt` | PyTorch `.pt` | 16,382,787 | Same size as root `.pt` | Per-run training artifact | Training archive |
| `Backend/ml/artifacts/mobilenet_v3_small/disease_model.pt` | PyTorch `.pt` | 6,248,563 | Challenger checkpoint | MobileNetV3-Small baseline (val macro F1 `0.9178`) | Not selected |
| `Backend/ml/artifacts/candidates/rice-yield-v1/yield_model.joblib` | scikit-learn Joblib | 1,030,772 | `B64020FDB252E1F95409616906C59FD19A5A899CF549BAF548E824BCDED00DFF` | `RandomForestRegressor` (`random_forest__lag_only`, `tn-rice-yield-v1`) | **Experimental / Candidate Only — NOT wired to production `/api/ai/predict-yield`** |

## 2. Digest & Metadata Integrity
- `disease_model.onnx` SHA-256 matches `disease_model.onnx.json.onnx_sha256` (`EXACT MATCH`).
- `disease_model.safetensors` SHA-256 matches `disease_model.onnx.json.source_safetensors_sha256` (`EXACT MATCH`).
- `disease_model.safetensors.json` SHA-256 matches `disease_model.onnx.json.source_metadata_sha256` (`EXACT MATCH`).
- `yield_model.joblib` SHA-256 matches `candidates/rice-yield-v1/model_metadata.json.model_sha256` (`EXACT MATCH`).
- Both `service/onnx_app.py` and `service/app.py` enforce `EXPECTED_MODEL_SHA256` and `EXPECTED_MODEL_METADATA_SHA256` in production and fail closed (`503` / startup abort) when missing or mismatched. No randomly initialized or silent fallback models exist.

## 3. Class Mapping & Preprocessing (`efficientnet_b0-paddy-v1`)
10 classes (`0..9`): `bacterial_leaf_blight`, `bacterial_leaf_streak`, `bacterial_panicle_blight`, `blast`, `brown_spot`, `dead_heart`, `downy_mildew`, `hispa`, `normal`, `tungro`.
Preprocessing: RGB, bilinear resize short edge `256`, center crop `224×224`, ImageNet mean `[0.485, 0.456, 0.406]`, std `[0.229, 0.224, 0.225]`.
Calibration: temperature scaling `T = 1.1625`, provisional inconclusive threshold `0.70`.

## 4. Note on Local `.venv` vs Deployment Runtime
- `Backend/ml/.venv` has `torch`, `safetensors`, `scikit-learn`, `fastapi`, `Pillow`, `pytest` — it does **not** currently have `onnxruntime` or `xgboost` installed.
- `Backend/ml/Dockerfile.onnx` and `.github/workflows/ci.yml` (`ml-tests` job) install `Backend/ml/requirements-inference-onnx.txt`, which provides `onnxruntime`.
- `Backend/ml/predict_yield.py` remains an unused template; `Backend/src/services/ai.service.ts` serves the transparent empirical estimate (`isMachineLearningValidated: false`).
