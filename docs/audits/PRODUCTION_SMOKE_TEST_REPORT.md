# AgriFlux — Production Smoke Test Report (`PRODUCTION_SMOKE_TEST_REPORT.md`)

**Date:** `2026-12-26T16:19Z–16:20Z` · **Mode:** Read-only (zero mutations, zero test records created).

| Service & Endpoint | HTTP | Verified Result |
|---|---:|---|
| Frontend `https://agri-flux-sandy.vercel.app/` | **`200`** | HTML shell served cleanly |
| Backend `GET /health` (cold start) | `503` | Transient while Render Free container woke up |
| Backend `GET /health` (warm, `18s` uptime) | **`200`** | `status: "healthy"`, `database: "connected"` (MongoDB), `blockchain: "healthy"` (`6/6` blocks verified, `lastVerificationValid: true`) |
| Backend `GET /api/knowledge` | **`200`** | Public TNAU corpus (`count: 10`) |
| Backend `GET /api/disease/status` (unauth) | **`401`** | Auth enforced |
| Backend `GET /api/auth/me` (unauth) | **`401`** | Auth enforced |
| Backend `GET /api/auth/users` (unauth) | **`401`** | Admin auth enforced |
| ML `GET /health` (warm) | **`200`** | `status: "ok"`, `modelLoaded: true`, `runtime: "onnxruntime"`, `temperature: 1.1625`, `inconclusiveThreshold: 0.7` |
| ML `GET /ready` | **`200`** | `ready: true`, `modelLoaded: true`, `integrityVerified: true`, `modelVersion: "efficientnet_b0-paddy-v1"` |
| ML `GET /model/info` (unauth) | **`401`** | Auth enforced |
| ML `POST /predict/disease` (unauth, no file) | **`401`** | Auth middleware verified before multipart parsing |
