# AgriFlux — ML Production Readiness (`ML_PRODUCTION_READINESS.md`)

**Audit Date:** 2026-12-28

## Verdict by Component

| Component | Readiness Verdict | Evidence | Remaining Action |
|---|---|---|---|
| **Paddy Disease Model (`efficientnet_b0-paddy-v1`)** | **READY FOR CONTROLLED PRODUCTION** | Real held-out test (`n=1,550`): `94.84%` acc, `94.37%` macro F1, calibrated ECE `0.0088`, threshold `0.70` selective acc `97.53%`, SHA-256 verified across `.safetensors` and `.onnx`. | Install `onnxruntime` locally only if running local ONNX smoke; verify live Render ONNX `/ready` + `/predict/disease` post-deploy. |
| **ONNX FastAPI Service (`service/onnx_app.py`)** | **READY (Pending Live Render Re-check)** | Fail-closed auth middleware runs before multipart parsing (`401`), requires `EXPECTED_MODEL_SHA256` & `EXPECTED_MODEL_METADATA_SHA256` in prod, returns `503` if model missing, `400`/`415` on bad uploads. | Confirm deployed Render service responds `200` on `/ready` with `modelVersion: "efficientnet_b0-paddy-v1"` and `integrityVerified: true`. |
| **Yield Prediction (`tn-rice-yield-v1` candidate)** | **EXPERIMENTAL — NOT PROMOTED** | `random_forest__lag_only` beats lag/mean baselines (`test RMSE 0.5449` vs `0.5852`, `R² 0.4260`). Crop/season selection is `user_confirmed` (not embedded in raw XLS). | Keep empirical endpoint labeled `isMachineLearningValidated: false` until independent APY source confirmation, field-level validation, and `xgboost` comparison (optional) are completed. |
| **Out-of-Distribution (OOD) Safety** | **PARTIAL** | Brightness/contrast/flat-image checks + `0.70` confidence threshold (`inconclusive`), plus explicit diagnostic limitation notice. Not a full OOD detector (e.g., non-rice leaves may still score high). | Gather field photos from Tamil Nadu smallholder plots and add dedicated leaf/non-leaf OOD gate in future iteration. |

## Reproducible Verification Procedure (Post-Deploy ONNX Service)
```bash
# 1. Readiness check (must return 200, integrityVerified: true, modelVersion: "efficientnet_b0-paddy-v1")
curl -sfS https://<ml-service-host>/ready

# 2. Auth ordering check (must return 401 without body validation 422)
curl -i -X POST https://<ml-service-host>/predict/disease

# 3. Authenticated real leaf inference check (must return 200 with limitations array)
curl -sfS -X POST https://<ml-service-host>/predict/disease \
  -H "X-ML-API-Key: $ML_INTERNAL_API_KEY" \
  -F "file=@sample_rice_leaf.jpg;type=image/jpeg"
```
