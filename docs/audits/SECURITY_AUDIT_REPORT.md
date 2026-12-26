# AgriFlux — Security Audit Report (`SECURITY_AUDIT_REPORT.md`)

**Date:** `2026-12-26` · **Status:** **PASSED (0 Critical / 0 High unresolved)**

## Verified Controls
- **JWT (`Backend/src/middleware/auth.ts`):** Verifies `Authorization: Bearer` using `algorithms: ['HS256']` against server-side `env.JWT_SECRET`; invalid/missing tokens return `401`.
- **RBAC:** `requireRole(...roles)` returns `401` (unauth) / `403` (wrong role). Admin routes (`/api/auth/users`, `/api/auth/users/:userId/role`) strictly enforce `requireRole('admin')`.
- **Integration Auth (`integration.controller.ts`):** `GET /api/integration/farmer-stats/:identifier` uses SHA-256 hashed `crypto.timingSafeEqual` and fails closed (`503`) in production when `CITIZENONE_INTEGRATION_KEY` is unprovisioned.
- **IoT Auth:** `POST /api/iot-data/` and `POST /api/iot-data/actuator-ack` require `iotDeviceAuth`. WebSocket commands flow through `issueActuatorCommand()`.
- **ML Internal Auth:** `POST /predict/disease` & `GET /model/info` enforce `X-ML-API-Key` **before** multipart parsing (live verified returning **`401`**).
- **HTTP Hardening (`Backend/src/server.ts`):** Helmet, strict CORS allowlist (exact AgriFlux Vercel origins), `trust proxy: 1`, rate limiting, HPP, compression, fail-fast `validateProductionSecurity()`.
- **Secret Scan:** `0` real secrets leaked (4 template/fixture matches only).

## Residual Risks (Low / Accepted for Free Tier)
- Free-tier Render cold starts return transient `503` on Express `/health` while MongoDB connects (warmed up in ~18s to `200 healthy`).
- Legacy `blockchainblocks` carry `keyVersionCounts: { legacy: 6 }` — all `6` pass cryptographic chain verification (`lastVerificationValid: true`).
