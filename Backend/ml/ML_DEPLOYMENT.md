# AgriFlux ML Deployment Guide

## Architecture Overview

### Local Development
`Frontend (localhost:3000) → Express Backend (127.0.0.1:5001) → FastAPI ML Service (127.0.0.1:8001) → disease_model.safetensors (CUDA / CPU)`

### Production (Zero-Cost Target: Render Free)
`Vercel Frontend → Render Express Backend → Render Free Web Service (https://agriflux-ml.onrender.com) → disease_model.onnx (CPU, ONNX Runtime)`

> **Note:** Render Free uses CPU-only containers (512 MiB RAM / 0.1 vCPU). Do **not** deploy PyTorch/CUDA to the free tier. Use `Backend/ml/Dockerfile.onnx` with `requirements-inference-onnx.txt`.

## Model Artifact Strategy

Model binaries are excluded from Git (`.gitignore` ignores `*.pt`, `*.pth`, `*.onnx`, `Backend/ml/.venv/`, and `Data/datasets/`).

| Artifact | Size | SHA-256 | Role |
|---|---:|---|---|
| `disease_model.onnx` | 16,589,328 bytes | `FE824D57FAD1213806DAD69204990B3992ABF1792719B06965EC879F21E0BC88` | Production CPU (Render) |
| `disease_model.onnx.json` | 1,454 bytes | `3A0F72A992D6F663B4792269A4F761EF8E5BCE0F823A167242FA514E89A66770` | Production metadata |
| `disease_model.safetensors` | 16,284,800 bytes | `E2F378C3142BA509F297DBDD8790C355523F33A174AFA613D8E03B603E0ABDB8` | Local dev / GPU / PyTorch CPU |
| `disease_model.safetensors.json` | 1,088 bytes | `E7A9021E92EBB3B5075477C514EC788A370A190A865ACE5B8E9353BE42550C9A` | Local metadata |
| `disease_model.pt` | 16,382,787 bytes | `F34D6986FE571913A114C106CE2B370B430F9EDA0D00A47A04CBBE740366F788` | Archived source checkpoint (do not serve) |

Production delivery uses a **separate private GitHub repository** (`Austin-Joshua/AgriFlux-Model-Assets`, release tag `efficientnet-b0-paddy-v1-onnx`) fetched at container startup by `Backend/ml/scripts/fetch_model_release.py` using a read-only `GITHUB_MODEL_TOKEN` and streaming SHA-256 verification.

## Render Web Service Configuration (`agriflux-ml`)

- **Service Type:** Render Free Web Service (public HTTPS URL; protected by strict `X-ML-API-Key` middleware, same region as the Express backend)
- **Runtime:** Docker
- **Root / Build Context:** `Backend/ml`
- **Dockerfile:** `Dockerfile.onnx`
- **Start Command:** (Dockerfile default `CMD`)
  ```sh
  sh -c 'if [ -n "${GITHUB_MODEL_TOKEN:-}" ]; then python /app/scripts/fetch_model_release.py || exit 1; export DISEASE_MODEL_PATH=/models/current/disease_model.onnx; fi; exec uvicorn service.onnx_app:app --host 0.0.0.0 --port ${PORT:-10000} --workers 1'
  ```
- **Required Environment Variables (`agriflux-ml`):**
  - `ML_ENV=production`
  - `MODEL_FORMAT=onnx`
  - `ML_INTERNAL_API_KEY` (must match Express backend secret)
  - `GITHUB_MODEL_TOKEN` (read-only fine-grained PAT for private model repo)
  - `GITHUB_MODEL_REPO=Austin-Joshua/AgriFlux-Model-Assets`
  - `GITHUB_MODEL_RELEASE_TAG=efficientnet-b0-paddy-v1-onnx`
  - `EXPECTED_MODEL_SHA256=FE824D57FAD1213806DAD69204990B3992ABF1792719B06965EC879F21E0BC88`
  - `EXPECTED_MODEL_METADATA_SHA256=3A0F72A992D6F663B4792269A4F761EF8E5BCE0F823A167242FA514E89A66770`
  - `MODELS_ROOT=/models` (optional; defaults to `/models`)
  - `DISEASE_TEMPERATURE=1.1625`
  - `DISEASE_INCONCLUSIVE_THRESHOLD=0.70`

- **Required Environment Variables (Express Backend on Render):**
  - `ML_SERVICE_URL=https://agriflux-ml.onrender.com` (Render Free Web Service HTTPS URL)
  - `ML_INTERNAL_API_KEY` (identical secret value)
  - `ML_SERVICE_TIMEOUT_MS=20000`

## Local Startup (Windows PowerShell)

```powershell
$envLine = Get-Content Backend/.env | Where-Object { $_ -match '^ML_INTERNAL_API_KEY=' } | Select-Object -First 1
$env:ML_INTERNAL_API_KEY = ($envLine -split '=', 2)[1].Trim().Trim('"').Trim("'")
$env:ML_BIND_HOST = '127.0.0.1'
$env:ML_PORT = '8001'
Set-Location Backend/ml
.\.venv\Scripts\python.exe -m uvicorn service.app:app --host 127.0.0.1 --port 8001
```

## CPU Inference Requirements & Safety

- PyTorch Safetensors CPU benchmark (local): **load 197.6 ms**, **median 86.4 ms**, **p95 116.6 ms** on a real `480×640` paddy image (`normal`, `0.9981`).
- Production `Dockerfile.onnx` eliminates PyTorch, TorchVision, and CUDA completely (`onnxruntime==1.32.0`, single-threaded sequential session, `--workers 1`).
- Production fails closed (`RuntimeError` on startup) if `ML_INTERNAL_API_KEY`, `EXPECTED_MODEL_SHA256`, or `EXPECTED_MODEL_METADATA_SHA256` is unset.
- `/ready` returns `HTTP 503` whenever model weights are missing, corrupted, or digest-unverified.
- Rice Yield candidate (`random_forest__lag_only`) is **not** deployed as a production API.

## Troubleshooting

1. **401 Unauthorized from FastAPI:** Verify `ML_INTERNAL_API_KEY` matches in both Express and FastAPI process environments (no trailing quotes/spaces).
2. **503 Service is not ready:** Check `GITHUB_MODEL_TOKEN` scope, repo/tag name, and SHA-256 env vars on `agriflux-ml`.
3. **Express reports `ml_service_offline`:** Confirm `ML_SERVICE_URL` is set to the Render Free Web Service URL `https://agriflux-ml.onrender.com` and both services reside in the same region.
