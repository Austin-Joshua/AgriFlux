# AgriFlux ML Operations Runbook

## 1. Start Locally (Disease Inference)

```powershell
$envLine = Get-Content Backend/.env | Where-Object { $_ -match '^ML_INTERNAL_API_KEY=' } | Select-Object -First 1
if (-not $envLine) { throw 'ML_INTERNAL_API_KEY missing in Backend/.env' }
$env:ML_INTERNAL_API_KEY = ($envLine -split '=', 2)[1].Trim().Trim('"').Trim("'")
$env:ML_BIND_HOST = '127.0.0.1'
$env:ML_PORT = '8001'
Set-Location Backend/ml
.\.venv\Scripts\python.exe -m uvicorn service.app:app --host 127.0.0.1 --port 8001
```

## 2. Verify Model Readiness

```powershell
# Liveness
Invoke-RestMethod http://127.0.0.1:8001/health
# Readiness (503 if weights missing/corrupt)
Invoke-RestMethod http://127.0.0.1:8001/ready
# Authenticated Express proxy status (requires valid farmer JWT)
curl.exe -H "Authorization: Bearer <JWT>" http://127.0.0.1:5001/api/disease/status
```

## 3. Troubleshooting Backend-to-ML Communication

| Symptom | Likely Cause | Action |
|---|---|---|
| `ml_service_offline` (`503`) | FastAPI stopped or wrong `ML_SERVICE_URL` | Confirm process running on `:8001` (local) or Render Web Service URL `https://agriflux-ml.onrender.com` (prod). |
| `401 Unauthorized` | Mismatched `ML_INTERNAL_API_KEY` | Verify exact key matches in both Express and FastAPI env vars (no quotes/whitespace). |
| `504 ml_service_timeout` | Cold-start or slow CPU load | Check `ML_SERVICE_TIMEOUT_MS` (default `20000 ms`) and confirm `--workers 1` with ONNX Runtime. |
| `503 model_missing` | Artifact not mounted/fetched or bad SHA-256 | Check `GITHUB_MODEL_TOKEN`, `GITHUB_MODEL_REPO`, `GITHUB_MODEL_RELEASE_TAG`, and both SHA-256 env vars. |

## 4. Handling Missing / Corrupted Model Artifacts

1. Never fall back to legacy `.pt` pickle files or fabricated predictions.
2. Verify `disease_model.onnx` SHA-256 matches `FE824D57FAD1213806DAD69204990B3992ABF1792719B06965EC879F21E0BC88` and `disease_model.onnx.json` matches `3A0F72A992D6F663B4792269A4F761EF8E5BCE0F823A167242FA514E89A66770`.
3. Re-run `python /app/scripts/fetch_model_release.py` inside the container (or restart the Render Web Service `agriflux-ml`). The script atomically swaps `/models/current` only after both digests verify.

## 5. Production Health Verification Checklist

After deploying `agriflux-ml` on Render:
1. Confirm `agriflux-ml` startup logs show verified download & activation (no secret printed).
2. Confirm `/ready` returns `200` with `integrityVerified: true` and `modelVersion: "efficientnet_b0-paddy-v1"`.
3. From the Express Render service, verify `GET /api/disease/status` returns `serviceReachable: true` and `modelLoaded: true`.
4. Submit one authenticated `POST /api/disease/predict` test image and confirm `200 OK` with expected response schema.
5. Note any QA record separately — never mix QA records into farmer analytics.
