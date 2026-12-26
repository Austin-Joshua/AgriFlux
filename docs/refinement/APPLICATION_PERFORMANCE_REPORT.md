# AgriFlux — Image Upload Pipeline, Performance & Acceptance Summary (`APPLICATION_PERFORMANCE_REPORT.md`)

**Date:** `2026-12-26`

## 1. Disease Image Upload Pipeline — **PRODUCTION READY**
- Verified end-to-end across `DiseaseDiagnosis.tsx` → `POST /api/disease/predict` (JWT auth, MIME `jpeg/png/webp`, `10 MB` cap, field ownership check, AbortController timeout) → Render FastAPI ONNX CPU `efficientnet_b0-paddy-v1` (auth before multipart, live `401` verified) → temperature-scaled softmax (`T=1.1625`, threshold `0.70`) → persisted in `diseaseassessments` (`qa_test` isolated) → TNAU advisory.
- **Image Storage Note:** Uploaded leaf bytes are forwarded in memory to FastAPI and **not** stored on ephemeral container disk (only metadata, prediction, alternatives, confidence, MIME & size persist in MongoDB). No cross-user image leakage.
- Full model metrics & calibration: [`Backend/ml/reports/ML_MODEL_EVALUATION_REPORT.md`](../../Backend/ml/reports/ML_MODEL_EVALUATION_REPORT.md) (`94.84%` acc, `94.37%` macro F1, `97.53%` selective acc at `94.13%` coverage).

## 2. Performance Optimizations Applied
- **`FieldSelector.tsx`:** Replaced N+1 mount waterfall (`GET /farms` + `N × GET /farms/:id/fields` on every route change) with a **token-keyed (user-isolated) `60s` TTL cache + in-flight deduplication**, invalidated on farm/field create/update (`FarmManagement.tsx`) and on `logout()` / token clear (`AuthContext.tsx`).
- **`AuthContext.tsx`:** Increased `register` timeout from `5s` → `25s` to tolerate Render Free cold starts.
- **`weather-ingestion.service.ts`:** `30m` fresh cache + `24h` stale fallback on `0.01°` grid reduces upstream Open-Meteo calls and avoids `503` storms.
- **Vite Production Build:** `2,660` modules built in **`7.15s`**; route-level lazy loading already active (`Dashboard`, `FarmManagement`, `CropHealthMonitoring`, `PredictiveIntelligence`, `DiseaseDiagnosis`, `LiveMarket`, `AdminDashboard`, etc.). Main chunk `index-*.js` (`1,322.04 kB` / `319.49 kB` gzip) remains a future code-splitting optimization.

## 3. Feature Classifications (Final)
| Feature / Pipeline | Classification |
|---|---|
| Paddy Disease Classifier (`efficientnet_b0-paddy-v1`) | **PRODUCTION READY** |
| Disease Image Upload & Persistence | **VERIFIED AND WORKING** |
| Satellite & NDVI (`CDSE` Statistical API + UI trigger) | **VERIFIED AND WORKING** (Polygon + clear pass required) |
| Live Weather Forecast (Open-Meteo + cache/stale fallback) | **WORKING WITH LIMITATIONS** (Render Free IP 429 on cold cache) |
| Historical Weather Cache (`38/38` local / absent in container) | **READY WITH LIMITATIONS** (research-only, git-ignored) |
| Crop Yield Risk Farmer UI (`Collecting History` / Admin diagnostics) | **VERIFIED AND WORKING** |
| Rice Yield ML Candidate (`random_forest__lag_only`) | **RESEARCH / EXPERIMENTAL** (API disabled) |
| Cross-page `FieldSelector` Caching & Auth Cold-Start Handling | **VERIFIED AND WORKING** |
| Local PyTorch-vs-ONNX Parity | **BLOCKED BY EXTERNAL DEPENDENCY** (`onnxruntime` absent in local `.venv`) |

## 4. Verification Summary (Local Only — Uncommitted)
- Backend: `npm run lint` **PASS**, `npm run build` **PASS**, `npm test` **`34/34` suites, `233/233` passed (`100.0%`)**.
- Frontend: `npm run lint` **PASS**, `npm run build` **PASS** (`2,660` modules, `7.15s`).
- CDSE OAuth2 live token exchange: **`HTTP 200`**.
- **Zero production MongoDB writes, zero deployments, zero Git commits/pushes.**
