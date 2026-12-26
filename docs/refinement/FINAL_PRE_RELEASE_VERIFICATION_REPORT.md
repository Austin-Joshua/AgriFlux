# AgriFlux — Final Pre-Release Verification Report (`FINAL_PRE_RELEASE_VERIFICATION_REPORT.md`)

**Date:** `2026-12-26` · **Mode:** Local verification & read-only production probes (**zero commits, zero pushes, zero deploys, zero production DB writes, zero env-var edits**).

## 1. Release Candidate Scope (`9` Modified Source Files + `5` Reports)

**Included (Ready to Release):**
- `Backend/src/controllers/environmental-data.controller.ts` (extracted `processAndPersistFieldNdvi` + non-blocking `scheduleBackgroundFieldNdvi`)
- `Backend/src/controllers/farm.controller.ts` (auto-triggers background NDVI on valid Polygon create/update via lazy import — zero circular dep)
- `Backend/src/services/weather-ingestion.service.ts` (`0.01°` grid, `30m` fresh TTL, `24h` stale fallback on `429`/timeout preserving original `issueTime`)
- `Backend/src/services/predictive-intelligence.service.ts` (accurate container-absent cache & `tn-rice-yield-v1` research-candidate wording; Suite 26 intact)
- `Frontend/src/pages/CropHealthMonitoring.tsx` (manual **"Calculate Field NDVI"** button retained as retry/refresh)
- `Frontend/src/pages/PredictiveIntelligence.tsx` (Admin-only `Model Readiness` / `Dataset Readiness`; farmer-friendly `Collecting History` / `Needs Field Data` / `Available`)
- `Frontend/src/components/FieldSelector.tsx` (token-keyed `60s` TTL cache + in-flight deduplication + `invalidateFieldSelectorCache`)
- `Frontend/src/pages/FarmManagement.tsx` (invalidates `FieldSelector` cache on farm/field create/update)
- `Frontend/src/context/AuthContext.tsx` (invalidates cache on logout/token clear; `register` timeout `5s` → `25s`)
- `docs/refinement/*.md` (`5` refinement & verification reports)

**Explicitly Excluded (Preserved Untouched):**
- `Backend/ml/yield_model/prepare_yield_dataset.py`
- `Backend/ml/yield_model/train_yield_models.py`
- `Backend/ml/tests/test_yield_model_candidate.py`
- `Backend/ml/PHASE_06_4_ML_READINESS_REPORT.md`
- `download_dataset.py`

## 2. Verification Matrix (Production vs Local Clearly Distinguished)

| Check | Environment | Result | Evidence |
|---|---|---|---|
| **CDSE Env Presence on Render** | Production | **BLOCKED (owner check needed)** | `render` CLI not installed; `GET /api/environmental/satellite/stac/status` returned `401` (auth-gated). Confirm `CDSE_CLIENT_ID` & `CDSE_CLIENT_SECRET` in Render dashboard without revealing values. |
| **Auto Background NDVI + Manual Retry** | Local | **LOCALLY VERIFIED** | `createField`/`updateField` trigger `scheduleBackgroundFieldNdvi` (non-blocking, skips in test mode & missing creds); manual button wired in `CropHealthMonitoring.tsx`. |
| **NDVI Persistence, Idempotency & RBAC** | Local (isolated `MongoMemoryServer` + live CDSE API) | **LOCALLY VERIFIED** | `persistedCount=2`, re-run `2 == 2` (idempotent), owner `GET` → `200` (`count=2`), cross-user `GET` → **`403`**. |
| **Weather Cache, `429`, Timeout & Recovery** | Local | **LOCALLY VERIFIED** | Cold `694ms` → hit `0ms` (`0.01°` grid), uncached `429` → `unavailable`, stale `429` → `stale: true` with original `issueTime`, recovery `cached: false`, timeout → `unavailable`. |
| **PyTorch vs ONNX Parity** | Local (isolated `scratch\ort-pkgs`, `.venv` untouched) | **LOCALLY VERIFIED** | `onnxruntime==1.32.0` vs `torch==2.14.1+cu126` on `5` real test images: **`top1_match=5/5`**, **`max_logit_diff=1.14e-05`**, **`max_prob_diff=6.56e-07`**. |
| **Backend Lint / Build / Full Tests** | Local | **LOCALLY VERIFIED** | `lint=0`, `build=0`, `test=0` (**`34/34` suites, `233/233` passed, `100.0%`**). |
| **Frontend Lint / Build** | Local | **LOCALLY VERIFIED** | `lint=0` (`0` errors, `0` warnings), `build=0` (`2,660` modules, `7.15s`) — run before doc-only writes; no frontend edits after passing build. |
| **ML Pytest Suite** | Local | **LOCALLY VERIFIED** | `104 passed, 0 failed, 2 warnings` (zero ML source files changed since). |
| **Live Production Endpoints** | Production (read-only) | **PARTIALLY VERIFIED** | Vercel `200`, Backend `/health` `200`, STAC status `401` (auth-gated); ML `/ready` & `/model/info` timed out at 20s during cold sleep in the final probe (previously verified warm: `/ready` `200`, `integrityVerified: true`, `/model/info` `401`). |
| **4-Account Interactive Walkthrough** | Production / Browser | **BLOCKED (owner-operated)** | Owner sessions & passwords intentionally not handled here; use checklist below. |

## 3. Owner 4-Account Walkthrough Checklist
1. **`farmer@agriflux.com`:** Create/open field with Polygon → verify weather loads → click **Calculate Field NDVI** (and confirm auto NDVI after save) → open Predictive Intelligence (confirm zero `"Blocked"`, `"0/38"`, or `Model Readiness`).
2. **`agronomist@agriflux.com`:** Confirm consultation workflow & zero Admin-only diagnostics.
3. **`admin@agriflux.com`:** Confirm Admin console shows governance only (zero farm links) & Predictive Intelligence displays `Model Readiness` / `Dataset Readiness`.
4. **`austinjoshuamj@gmail.com`:** Sign in via Google & email/password → verify both route to `/admin` with zero cached field leakage from other accounts.
