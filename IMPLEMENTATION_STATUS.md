# AgriFlux — Implementation Status (`IMPLEMENTATION_STATUS.md`)

**Last Updated:** 2026-12-28  
**Branch:** `main` (Phase 1 hardening on open PR)  
**Note:** Detailed audit findings, record counts, and verification evidence are kept privately outside the public repository.

| Area / Feature | Status | Summary |
|---|---|---|
| **Auth, Sessions & Single-Owner Admin** | **IMPLEMENTED** | First-party `httpOnly; Secure; SameSite=Lax` cookies via same-origin `/api` proxy, CSRF origin check on cookie mutations, `tokenVersion` revocation, single-owner admin read from `OWNER_ADMIN_EMAIL` env var (no email hardcoded; if unset, no account receives admin access), and short-lived `scope: 'socket'` token (`POST /api/auth/socket-token`) with exponential backoff retry. |
| **Database & Persistence (MongoDB Atlas)** | **IMPLEMENTED** | Persistent MongoDB collections for farms, fields, devices, IoT readings/aggregates, recommendations, consultations, reports, market prices, satellite/soil/weather observations, and audit blocks. Partial unique indexes separate verified soil records from field-scoped unverified farmer submissions (legacy index migration planned — not yet executed on production). |
| **Observability & Health Probes** | **IMPLEMENTED** | `safeErr()` masks internal errors in production. `X-Request-Id` correlation header enabled. Public `GET /health` and `GET /ready` return minimal status only; detailed diagnostics require authenticated owner-admin access. |
| **ESP32 Firmware (`IoT/esp32_soil_sensor.ino`)** | **CODE READY — HARDWARE UNTESTED** | TLS with mandatory `ROOT_CA` PEM (no insecure fallback), per-device credentials, sensor sanity checks, command polling, relay acknowledgement, maximum run cutoff, and server-lost fail-safe OFF. Physical hardware demonstration pending. |
| **Irrigation UI & Live Socket.IO** | **IMPLEMENTED (Local Verified)** | Auto-selects sole field when a farmer has one field; prompts clearly when multiple fields exist. Socket reconnects after reload using short-lived socket tokens with exponential backoff retry and polling fallback. |
| **Multilingual AI Copilot (Gemini + RAG + Tools)** | **IMPLEMENTED** | Gemini primary provider with optional local Ollama provider, owner-scoped tool calls, and RAG source citations. |
| **Paddy Disease Detection (ML)** | **IMPLEMENTED (Local Verified)** | Calibrated EfficientNet-B0 (`efficientnet_b0-paddy-v1`) with SHA-256 artifact integrity verification, auth-before-body-validation middleware, magic-byte upload checks, and explicit diagnostic limitations. Remote ML runtime verification pending. |
| **Crop Yield Prediction (ML)** | **EXPERIMENTAL (Not Promoted)** | Production endpoint uses a transparent empirical formula (`isMachineLearningValidated: false`). Candidate district-level model remains experimental pending independent source header verification and season-split validation. |
| **Copernicus CDSE Satellite & NDVI** | **LIVE-VERIFIED (Read-Only Local)** | OAuth2, STAC scene search, and Sentinel Hub Statistical API (`proj4` UTM 10 m resolution, `SCL=6` water preserved for flooded paddy) verified read-only. Persisted production observation check pending. |
| **Live Weather (Open-Meteo)** | **IMPLEMENTED & VERIFIED** | Live forecast API and historical district ERA5 archive pipeline. |
| **Market Intelligence (AGMARKNET / CEDA)** | **IMPLEMENTED** | Dual-provider backend with honest unavailable/stale states and commodity search. |
| **Agronomist Review Workflow** | **IMPLEMENTED** | Assigned-farmer scoping and database lookup of reviewer display names. |
| **Frontend Quality, A11y & i18n** | **IMPLEMENTED** | Six languages (`en`, `hi`, `ta`, `te`, `kn`, `ml`) synced via `check:i18n`. Dark-mode contrast fix applied; manual Lighthouse CI workflow configured. |
| **CI/CD Workflows** | **IMPLEMENTED** | `ci.yml` (frontend, backend, ML tests, Docker), `security.yml` (CodeQL), and manual `lighthouse.yml`. |

## Automated Verification Baseline
- Backend: ESLint, TypeScript build, and automated Node test runner.
- Frontend: `check:i18n`, ESLint, and Vite production build.
- ML service: `pytest` suite covering auth ordering, integrity, preprocessing, and dataset validation.
- Physical ESP32 hardware demo: **Not verified** (manual human test required).
