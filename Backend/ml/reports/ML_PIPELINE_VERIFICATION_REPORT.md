# AgriFlux — ML Pipeline Verification Report (`ML_PIPELINE_VERIFICATION_REPORT.md`)

**Audit Date:** `2026-12-26`

## 1. Local Automated Checks

- **Python compile check (`compileall`):** **PASS (`0`)** across `disease`, `service`, `scripts`, `yield_model`, `tests`.
- **Pytest suite (`Backend/ml/tests`):** **`104 passed, 0 failed, 2 warnings` (`125.42s`)** (executed in the immediately preceding verification step; zero ML source files changed since).
- **Ruff:** Not installed in `Backend/ml/.venv` (skipped).
- **Local `onnxruntime` parity test:** **BLOCKED locally** (not installed in training venv; runs inside Render `Dockerfile.onnx`).

## 2. Live Production Inference Service (`https://agriflux-ml.onrender.com`)

Executed live read-only probes on `2026-12-26T16:12:15Z`:

| Endpoint | HTTP Status | Key Verified Fields |
|---|---:|---|
| `GET /health` | `200` | `checkpointExists: true`, `runtime: "onnxruntime"`, `device: "cpu"`, `temperature: 1.1625`, `inconclusiveThreshold: 0.7` |
| `GET /ready` | `200` | `ready: true`, `status: "ready"`, `modelLoaded: true`, `integrityVerified: true`, `modelVersion: "efficientnet_b0-paddy-v1"` |
| `GET /model/info` (unauth) | **`401`** | Auth enforced |
| `POST /predict/disease` (unauth, no file) | **`401`** | Auth middleware runs before multipart parsing |

- **Authenticated live inference test:** Not re-invoked during this read-only audit (no internal API key copied/exposed; previous authenticated tests succeeded and Express `/api/disease/status` is wired to `/health` + `/ready`).

## 3. Express Backend ML Proxy Integration

- `Backend/src/controllers/disease.controller.ts` requires both `ready === true` and `integrityVerified === true` on cold `/ready` fallback before promoting `modelLoaded: true`.
- Rice yield candidate (`random_forest__lag_only`) is **not** wired to FastAPI or production Express endpoints.
