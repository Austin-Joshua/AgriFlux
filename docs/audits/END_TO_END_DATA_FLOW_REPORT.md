# AgriFlux — End-to-End Data Flow Report (`END_TO_END_DATA_FLOW_REPORT.md`)

**Date:** `2026-12-26` · **Status:** **VERIFIED**

- **Standard Request Lifecycle:** React Component → Axios API client (`Authorization: Bearer JWT`) → Express CORS/Helmet/RateLimiter → `auth` (`HS256`) + `requireRole` → Controller → Service → Mongoose Model → MongoDB Atlas (`agriflux`) → JSON response → UI state.
- **Disease Inference Flow:** `DiseaseDiagnosis.tsx` → `POST /api/disease/predict` (MIME/size/ownership checked) → FastAPI `POST /predict/disease` (`X-ML-API-Key`, ONNX CPU `efficientnet_b0-paddy-v1`) → calibrated softmax (`T=1.1625`, threshold `0.70`) → persisted in `diseaseassessments` (with `qa_test` isolation) → TNAU advisory returned.
- **Production DB State (Post-Cleanup):** `users: 4`, `marketprices: 397`, `blockchainblocks: 6` (`lastVerificationValid: true`), `quarantined_fieldrecommendations: 3`, all user-owned operational collections pristine at `0`.
- **Yield Model Restriction:** `random_forest__lag_only` is NOT wired into production FastAPI/Express inference.
