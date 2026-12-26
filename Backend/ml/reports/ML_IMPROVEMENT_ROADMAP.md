# AgriFlux — ML Improvement Roadmap (`ML_IMPROVEMENT_ROADMAP.md`)

**Audit Date:** `2026-12-26` · Prioritized, evidence-backed next steps (no unapproved changes executed).

| Priority | Category | Finding & Evidence | Proposed Fix | Risk | Validation Required |
|---|---|---|---|---|---|
| **P1** | Data quality | DES APY raw `.xls` lacks embedded `Crop=Rice` / `Season=Whole Year` filter headers; supplemental export is byte-identical. | Archive portal screenshot under `Data/datasets/yield/metadata/` and obtain season-split (Kharif/Rabi) official DES exports with preserved headers before building seasonal models. | Low | Hash verification + updated provenance sidecar |
| **P2** | Model quality (Yield) | Whole-year weather degraded Val RMSE across all 3 families; `6` sparse districts (`3` rows) + `Chennai` (`2` rows, `< 250 ha`). | Align existing `38/38` daily Open-Meteo cache strictly to crop-season windows once seasonal APY data exists; add `low_area_advisory` & `sparse_history` flags to future Yield API contract. | Medium | Chronological CV beating `lag_only` Val RMSE + district matrix |
| **P3** | Minor defect (Disease local) | `champion_calibration_and_smoke.json` local PyTorch smoke response reported `modelVersion: "unknown"` (live ONNX `/ready` correctly reports `efficientnet_b0-paddy-v1`). | Propagate `model_version` from `disease_model.safetensors.json` in `Backend/ml/service/app.py` loader. | Low | `pytest` regression asserting `modelVersion` |
| **P4** | Verification gap | `onnxruntime` not installed in local `Backend/ml/.venv`. | Optionally run PyTorch-vs-ONNX logit parity inside Docker build/CI stage using `Dockerfile.onnx` (keep training venv lean). | Low | Max abs logit diff `< 1e-4` on test samples |
| **P5** | Optional UX/ops | Cold Render `/health` returns `status: "model_missing"` before `/ready` lazy-loads the ONNX session (Express already handles this). | Consider distinguishing `"not_loaded_yet"` from `"model_missing"` when `checkpointExists === true`. | Low | Update `/health` contract test + Express status test |

## Model Promotion Policy
- Keep **`efficientnet_b0-paddy-v1`** live & unchanged unless a candidate demonstrably improves held-out test metrics and calibration without regressing latency or selective accuracy.
- Keep **`random_forest__lag_only`** in **RESEARCH / EXPERIMENTAL** status (API disabled) until P1 and P2 pass.
