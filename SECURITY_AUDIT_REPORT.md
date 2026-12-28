# AgriFlux — Security Audit Report (`SECURITY_AUDIT_REPORT.md`)

**Audit Date:** 2026-12-28  
**Branch:** `fix/smoke-review-socket-soil-errors` (`7aa57b78` + local sprint additions)

## 1. Automated Dependency & Static Analysis Results
- **`npm audit --audit-level=low` (Backend, incl. devDependencies):** **`0 vulnerabilities`**
- **`npm audit --audit-level=low` (Frontend, incl. devDependencies):** **`0 vulnerabilities`**
- **`npm audit --audit-level=low` (Root, incl. devDependencies):** **`0 vulnerabilities`**
- **GitHub CodeQL (`code-scanning/alerts`):** **`0` open alerts** (`26` fixed, `16` dismissed).
- **GitHub Dependabot (`dependabot/alerts?state=open`):** **`2` open moderate (`pip`) alerts** — both for `pillow==13.0.0` (**CVE-2026-137940** in `Backend/ml/requirements-inference.txt` and `requirements-inference-onnx.txt`).

## 2. Prioritized Findings & Status

| Severity | Area / Location | Finding | Status & Evidence |
|---|---|---|---|
| **Medium** | `Backend/ml/requirements-inference*.txt` | `pillow==13.0.0` CVE-2026-137940 (`ImageMath` integer division/modulo). | **MITIGATED (No PyPI patch yet)** — `ImageMath` is never called anywhere in `Backend/ml/` (verified via grep); only JPEG/PNG/WEBP decoded to RGB accepted. Upgrade as soon as patched Pillow releases. |
| **Medium** | `Backend/src/routes/auth.routes.ts`, `middleware/auth.ts`, `useIoT.ts` | Cross-origin Socket.IO had no token after cookie-only reload. | **FIXED (`7aa57b78`)** — Added `POST /api/auth/socket-token` minting 5-minute `scope: 'socket'` HS256 JWT respecting `tokenVersion`; REST `auth` rejects `scope: 'socket'` (`401`); zero browser-storage tokens. |
| **Medium** | `Database/Models/SoilObservation.ts`, `environmental-data.controller.ts` | Farmer soil ingest lacked coordinate-to-field proximity check and `fieldId`-scoped unverified dedup. | **FIXED (`7aa57b78`)** — Added `validateCoordinatesNearField()`, partial unique indexes, ownership check, forced `status: 'unverified'`, excluded from public lookups. |
| **Low** | `Backend/src/controllers/environmental-data.controller.ts` | `getLiveWeatherForecast` and `searchCopernicusScenes` returned raw `error.message`. | **FIXED (`7aa57b78`)** — Wrapped with `safeErr(...)`. |
| **Low** | `Backend/src/server.ts` (`GET /health`, `GET /api/health`) | Public `/health` returns internal blockchain summary fields (`chainLength`, `persistedBlocks`, `failedBlockIndices`, `keyVersionCounts`, `keySource`). | **DOCUMENTED** — Added minimal public `GET /ready` / `GET /api/ready` (`{ ready, status, database, timestamp }`) + `X-Request-Id` correlation header. Full ledger verification (`GET /api/blockchain/verify`) remains strictly owner-admin (`403` verified for farmer/demo). Future cleanup: restrict detailed `blockchain` object on `/health` to owner-admin. |
| **Low** | `Backend/src/controllers/auth.controller.ts` | `loginAttemptsMap` and `resetCodeAttemptsMap` live in memory (reset on restart / unshared across workers). | **DOCUMENTED** — Safe for single-worker Render Free (`WEB_CONCURRENCY=1`); move to MongoDB TTL collection before horizontal scaling. |
| **Low** | `Backend/src/scripts/fix-legacy-google-passwords.ts` (PR #5) | Existing Atlas Google accounts created before random-password fix may still hold legacy predictable hash. | **PENDING PROD DRY-RUN** — Script created on open PR #5; **not executed on production**. Run dry-run first before any `--apply`. |
| **Low** | `Backend/src/server.ts` + Atlas indexes | Legacy non-partial unique index on `soilobservations` must be dropped once on Atlas when deploying PR #6 so partial unique indexes build cleanly. | **DOCUMENTED** — Verified in `MongoMemoryServer` via `syncIndexes()`. |

## 3. Verified Security Controls (Confirmed Present & Tested)
- Single-owner admin (`austinjoshuamj@gmail.com`) enforced via `isRealAdmin()`; Atlas confirmed `admins: 1` across `4` users.
- First-party `httpOnly; Secure; SameSite=Lax` cookie via Vercel `/api/:path*` proxy; CSRF Origin guard on cookie mutations; `tokenVersion` revocation on REST & Socket.IO; zero `localStorage` JWT storage.
- `deviceOnlyAuth` isolates `GET /api/iot-data/pending-command`; ESP32 firmware uses `WiFiClientSecure` with mandatory `ROOT_CA` PEM (no `setInsecure()`), per-device tokens, 15-min cutoff, and 30-s server-lost fail-safe OFF.
- `onnx_app.py` checks `X-ML-API-Key` constant-time before body validation (`401` confirmed) and fails closed on missing SHA-256 digests in production.
- `X-Request-Id` correlation header added and verified (`audit-corr-123` echoed cleanly).
