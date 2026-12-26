# AgriFlux — Target Architecture (`AGRIFLUX_TARGET_ARCHITECTURE.md`)

**Design Principles:** Modular monolith Node/TypeScript backend + independently deployable CPU-only ONNX FastAPI service (`$0/mo` Render Free). Zero Kubernetes, zero paid message brokers, zero paid disks.

1. **Presentation (`Frontend/` — Vercel Free):** React `18`, Vite `8` (Rolldown), TypeScript, 6-language `i18next`, progressive light-botanical-green design system (Phase 02 landed on `/`, Phases 03–06 incrementally).
2. **API & Domain Layer (`Backend/` — Render Free Web Service):** Express `4`, TypeScript, `helmet`/`hpp`/`rateLimit`/strict CORS, JWT + RBAC + owner-scoped `canUserAccessField()`, modular domain services (`FieldIntelligenceService`, `assistant.service.ts`, `iot-domain.service.ts`, `environmental-registry.ts`, `blockchain.service.ts`, `scheduler.worker.ts`).
3. **Persistence (MongoDB Atlas Free):** `30` Mongoose models with ownership scoping, atomic claim-first concurrency guards (Marketplace/Equipment), versioned hash-linked audit ledger (`audit-v1` + bounded legacy verification).
4. **ML Inference (`Backend/ml/Dockerfile.onnx` — Render Free Web Service):** Python `3.12-slim`, `onnxruntime==1.32.0`, `438 MB`, UID `1001`, `--workers 1`, startup download from **PRIVATE** GitHub Release (`Austin-Joshua/AgriFlux-Model-Assets`, tag `efficientnet-b0-paddy-v1-onnx`) with mandatory SHA-256 verification and `X-ML-API-Key` fail-closed auth.
5. **External Integrations:** Open-Meteo (with `QuotaLedger`), Copernicus Sentinel-2 CDSE (auth-gated), Gemini API (backend-only), AGMARKNET/market services.
6. **Yield ML Pipeline (Future):** Authoritative `prepare_apy_dataset.py` + `weather_integration.py` + `feature_schema.json` (`13` predictors, Jun 1 – May 31 agricultural year, strict chronological split `589/93/113`, `scikit-learn`).
