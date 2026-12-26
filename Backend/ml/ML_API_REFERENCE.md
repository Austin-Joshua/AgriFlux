# AgriFlux ML API Reference

## Service Authentication

- **Express → FastAPI:** Server-side header `X-ML-API-Key: <ML_INTERNAL_API_KEY>` verified with constant-time `hmac.compare_digest`.
- **Frontend → Express:** Standard JWT Bearer authentication (`Authorization: Bearer <jwt>`). The frontend never receives `ML_SERVICE_URL` or `ML_INTERNAL_API_KEY`.
- **Production fail-closed:** Unauthenticated dev bypass is disabled in production (`ML_ENV=production`) and whenever uvicorn is launched without a verified loopback bind.

## FastAPI Internal Endpoints (`service.app` & `service.onnx_app`)

### `GET /health` (Liveness)
Returns process status without leaking secrets or filesystem paths.
```json
{
  "status": "ok",
  "modelLoaded": true,
  "checkpointExists": true,
  "device": "cpu",
  "runtime": "onnxruntime",
  "temperature": 1.1625,
  "inconclusiveThreshold": 0.7,
  "timestamp": "2026-12-26T12:00:00+00:00"
}
```
> On a freshly started `onnx_app` instance prior to the first `/ready` or `/predict/disease`, `/health` reports `status: "model_missing"`, `modelLoaded: false`, `checkpointExists: true`. Express `GET /api/disease/status` automatically probes `/ready` once in that state.

### `GET /ready` (Readiness)
Loads and verifies model + metadata digests. Returns `HTTP 200` only when ready, or `HTTP 503` otherwise.
```json
{
  "ready": true,
  "status": "ready",
  "modelLoaded": true,
  "integrityVerified": true,
  "modelVersion": "efficientnet_b0-paddy-v1",
  "runtime": "onnxruntime",
  "timestamp": "2026-12-26T12:00:00+00:00"
}
```

### `GET /model/info`
Requires `X-ML-API-Key` in production. Returns `HTTP 503` if model is not loaded.
```json
{
  "loaded": true,
  "supportedClasses": [
    "bacterial_leaf_blight", "bacterial_leaf_streak", "bacterial_panicle_blight",
    "blast", "brown_spot", "dead_heart", "downy_mildew", "hispa", "normal", "tungro"
  ],
  "inconclusiveThreshold": 0.7,
  "temperature": 1.1625,
  "scoreType": "temperature_scaled_softmax",
  "arch": "efficientnet_b0",
  "modelVersion": "efficientnet_b0-paddy-v1",
  "runtime": "onnxruntime"
}
```

### `POST /predict/disease`
Requires `X-ML-API-Key`. Accepts `multipart/form-data` with field `file` (`image/jpeg`, `image/png`, or `image/webp`, max `10 MB`, `64×64` to `8192×8192`, max `25M` pixels).

Response (`200 OK`):
```json
{
  "status": "ok",
  "predictedClass": "normal",
  "confidence": 0.9981,
  "rawConfidence": 0.999,
  "temperature": 1.1625,
  "scoreType": "temperature_scaled_softmax",
  "inconclusiveThreshold": 0.7,
  "alternatives": [
    { "class": "normal", "confidence": 0.9981, "rawConfidence": 0.999 }
  ],
  "modelVersion": "efficientnet_b0-paddy-v1",
  "supportedClasses": ["bacterial_leaf_blight", "..."],
  "inferenceTimestamp": "2026-12-26T12:00:00+00:00",
  "limitations": ["..."]
}
```
Error codes: `400` (empty/corrupt/blank/dark/overexposed/bad dims), `401` (missing or invalid `X-ML-API-Key`), `413` (>10 MB), `415` (unsupported or spoofed MIME), `503` (model not loaded).

## Express Public Proxy Endpoints (`Backend/src/routes/disease.routes.ts`)

All routes require JWT `auth` middleware.

- `GET /api/disease/status` — Calls FastAPI `/health` (and `/ready` once if cold-start with `checkpointExists: true`). Never leaks internal API keys.
- `POST /api/disease/predict` — Accepts `{ imageBase64, mimeType, filename?, fieldId?, qaTestMode?, qaReason? }`. Verifies optional `fieldId` ownership via `canUserAccessField()`. Forwards multipart bytes to FastAPI `/predict/disease` with `AbortController` timeout (`ML_SERVICE_TIMEOUT_MS`, default `20000 ms`). Rejects `qaTestMode: true` in production (`403`).
- `GET /api/disease/history` — Owner-scoped history (`?classification=all|real|qa`). Returns `realCount` and `qaCount` separately.
- `GET /api/disease/advisory/:diseaseClass` — Returns TNAU-cited advisory for the predicted disease class.

## Rice Yield API Status

**Disabled.** No production Express route or FastAPI endpoint exposes `Backend/ml/artifacts/candidates/rice-yield-v1/yield_model.joblib` until season-specific (Kharif/Rabi) DES APY data and aligned weather validation gates pass.
