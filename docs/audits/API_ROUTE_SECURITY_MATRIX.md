# AgriFlux — API & Route Security Matrix (`API_ROUTE_SECURITY_MATRIX.md`)

**Date:** `2026-12-26` · Canonical routes: [`docs/ROUTE_MAP.md`](../ROUTE_MAP.md) & [`docs/API_ENDPOINT_MAP.md`](../API_ENDPOINT_MAP.md).

## Express Router Auth Classification (`20` routers)

| Router | Protection | Notes |
|---|---|---|
| `auth.routes.ts` | Mixed (`7` public auth w/ rate limiters, `3` `auth`, `2` `auth + requireRole('admin')`) | `/login`, `/register`, `/social-login`, `/send-otp`, `/verify-otp`, `/forgot-password`, `/logout` throttled |
| `ai.routes.ts` | All `5` routes `auth` | Yield API research model NOT exposed |
| `assistant.routes.ts` | `router.use(auth)` (`4` routes) | Owner-scoped conversations |
| `blockchain.routes.ts` | `auth` | Read-only verify/certificate endpoints |
| `consultation.routes.ts` | `auth` | Role & owner-scoped bookings |
| `dashboard.routes.ts` | `router.use(auth)` (`6` routes) | Owner-scoped alerts & overview |
| `disease.routes.ts` | `router.use(auth)` (`4` routes) | Live verified `/status` → `401` unauth |
| `environmental-data.routes.ts` | Public read (`6` reference routes) + `auth` (`4` satellite routes) | Market/weather/soil public reference data |
| `equipment.routes.ts` | `router.use(auth)` (`10` routes) | Owner-scoped mutations |
| `farm.routes.ts` | `router.use(auth)` (`14` routes) | Owner-scoped farms, fields, devices |
| `field-intelligence.routes.ts` | `router.use(auth)` | Owner-scoped + agronomist review |
| `finance.routes.ts` | `router.use(auth)` | Owner-scoped ledger |
| `integration.routes.ts` | Public `/status` + timing-safe `X-Integration-Key` `/farmer-stats/:identifier` | Fails closed `503` if key missing in prod |
| `intelligence.routes.ts` | `router.use(auth)` (`4` routes) | Owner-scoped assessments |
| `iot.routes.ts` | `iotDeviceAuth` (`2` device ingest/ack) + `auth` (`5` read/control, `farmer`/`admin` on `/control`) | Safety interlock enforced |
| `knowledge.routes.ts` | Public `GET /` (`1` route) | Verified TNAU corpus (`count: 10`) |
| `marketplace.routes.ts` | `router.use(auth)` (`11` routes) | Atomic claim-first & admin moderation |
| `operations.routes.ts` | `router.use(auth)` (`9` routes) | Owner-scoped cycles & activities |
| `report.routes.ts` | `router.use(auth)` (`5` routes) | Owner-scoped JSON & PDF |
| `scheduler.routes.ts` | `router.use(auth)` (`6` routes) | Admin `/health`, owner-scoped jobs |

## Live Auth Checks (`2026-12-26`)
- `GET /api/knowledge` → `200` (public corpus).
- `GET /api/disease/status` (unauth) → **`401`**.
- `GET /api/auth/me` (unauth) → **`401`**.
- `GET /api/auth/users` (unauth) → **`401`**.
- `GET https://agriflux-ml.onrender.com/model/info` (unauth) → **`401`**.
