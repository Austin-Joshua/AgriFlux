# AgriFlux — ML System Audit Report (`ML_SYSTEM_AUDIT_REPORT.md`)

**Audit Date:** `2026-12-26` · **Scope:** ML subsystem ONLY (read-only; zero DB writes, zero deployments, zero commits/pushes).

## 1. Model Inventory

| Model | Task | Algorithm | Dataset | Training Status | Deployment Status | Final Verdict |
|---|---|---|---|---|---|---|
| **`efficientnet_b0-paddy-v1`** | 10-class paddy leaf disease classification | EfficientNet-B0 (PyTorch → Safetensors → ONNX opset 20) | Paddy Doctor (`7,233` train / `1,550` val / `1,550` test) | Trained, evaluated & calibrated (`T=1.1625`) | **LIVE** on `https://agriflux-ml.onrender.com` (ONNX CPU) | **PRODUCTION READY** |
| **`random_forest__lag_only` (`tn-rice-yield-v1`)** | District-level Tamil Nadu rice yield regression (`t/ha`) | `RandomForestRegressor` (`300` trees, `max_depth=4`) | DES APY (`795` complete rows, `1997–2022`) + Open-Meteo `38/38` | Trained & evaluated chronologically (12 models compared) | **DISABLED** (no FastAPI route exposed) | **RESEARCH / EXPERIMENTAL** |
| `mobilenet_v3_small` | Disease baseline comparison | MobileNetV3-Small (`.pt` artifact only) | Paddy Doctor | Trained locally for comparison | Not deployed | **RESEARCH / EXPERIMENTAL** |
| Rule-based agronomic engine (`Backend/src/services/ai.service.ts`) | Irrigation, soil, climate risk heuristics | Deterministic formulas (non-ML) | User/field telemetry & environmental data | N/A | Express API | **READY WITH LIMITATIONS** (not statistical ML) |

## 2. Subsystem Architecture

```mermaid
flowchart LR
  FE["Frontend (React/Vercel)"] --> BE["Express API (/api/disease/*)"]
  BE -->|"POST /predict/disease (X-ML-API-Key)"| ML["FastAPI ONNX Service (Render Free CPU)"]
  GH["Private GitHub Release"] -->|"SHA-256 verified fetch at boot"| ML
  ML --> ONNX["disease_model.onnx (16.59 MB, opset 20)"]
```

## 3. Verified Live Production ML Check (`2026-12-26T16:12Z`)

- `GET /health` → `200` (`checkpointExists: true`, `runtime: "onnxruntime"`, `device: "cpu"`, `temperature: 1.1625`, `inconclusiveThreshold: 0.7`, `modelLoaded: false` on cold container before `/ready`).
- `GET /ready` → `200` (`ready: true`, `status: "ready"`, `modelLoaded: true`, `integrityVerified: true`, `modelVersion: "efficientnet_b0-paddy-v1"`, `runtime: "onnxruntime"`).
- `GET /model/info` (unauth) → **`401`**.
- `POST /predict/disease` (unauth, no file) → **`401`** (auth middleware runs before multipart parsing).

## 4. Defects & Findings

1. **Low severity (`champion_calibration_and_smoke.json`):** Local PyTorch `fastapi_smoke.sample_response.modelVersion` returned `"unknown"` instead of `"efficientnet_b0-paddy-v1"`. Production ONNX `/ready` correctly returns `"efficientnet_b0-paddy-v1"`.
2. **Environment gap:** `onnxruntime` is not installed in local training venv `Backend/ml/.venv`, so local PyTorch-vs-ONNX logit parity could not be re-executed directly on this host.
3. **Data provenance gap (Yield):** Raw DES APY `.xls` is HTML-disguised and omits embedded `Crop=Rice` / `Season=Whole Year` filter headers (currently `user_confirmed`).
4. **Cold-start status nuance:** On cold Render startup, `GET /health` returns HTTP `200` with `status: "model_missing"` / `modelLoaded: false` until `/ready` runs; Express `disease.controller.ts` already handles this by probing `/ready` when `checkpointExists === true`.

## 5. Overall ML Verdict

**YES — with scoped distinction:** AgriFlux's deployed Disease Classification ML subsystem (`efficientnet_b0-paddy-v1`) is **genuinely reliable, SHA-256 integrity-verified, calibrated, auth-hardened, and live in production**. The Rice Yield candidate (`random_forest__lag_only`) is **honestly evaluated and properly kept disabled** as a research candidate pending season-specific DES APY data with embedded filter headers.
