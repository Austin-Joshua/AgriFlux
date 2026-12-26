# AgriFlux — Backend API Endpoint Map (`API_ENDPOINT_MAP.md`)

Authoritative sources: [`Backend/src/server.ts`](../Backend/src/server.ts) and `Backend/src/routes/*.ts` (`151` router endpoints + `2` server health routes).

## Server Direct Routes

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/` | Root service banner |
| `GET` | `/health` | Express liveness & DB status |

## Mounted Routers (`/api/*`)

| Prefix | Router File | Endpoints |
|---|---|---|
| `/api/auth` | `auth.routes.ts` | `POST /send-otp`, `POST /verify-otp`, `POST /register`, `POST /login`, `POST /social-login`, `POST /forgot-password`, `POST /logout`, `GET /me`, `PATCH /profile`, `POST /change-password`, `GET /users` (admin), `PATCH /users/:userId/role` (admin) |
| `/api/ai` | `ai.routes.ts` | `POST /predict-yield`, `POST /irrigation-schedule`, `POST /soil-analysis`, `POST /climate-risk`, `POST /simulate-climate` |
| `/api/assistant` | `assistant.routes.ts` | `GET /status`, `POST /chat`, `GET /conversations`, `GET /conversations/:conversationId` |
| `/api/blockchain` | `blockchain.routes.ts` | `GET /chain`, `GET /verify`, `POST /log`, `GET /certificate/:index` |
| `/api/consultations` | `consultation.routes.ts` | `GET /experts`, `POST /book`, `GET /my-bookings`, `GET /all`, `PATCH /:id/status` |
| `/api/dashboard` | `dashboard.routes.ts` | `GET /overview`, `GET /alerts`, `POST /alerts/sync`, `POST /alerts/read-all`, `PATCH /alerts/:alertId/read`, `PATCH /alerts/:alertId/dismiss` |
| `/api/disease` | `disease.routes.ts` | `GET /status`, `POST /predict`, `GET /history`, `GET /advisory/:diseaseClass` |
| `/api/environmental` | `environmental-data.routes.ts` | `GET /registry`, `GET /weather`, `GET /weather/live`, `GET /market/prices`, `GET /satellite/ndvi`, `GET /satellite/stac/status`, `POST /satellite/stac/search`, `POST /satellite/ndvi/process`, `GET /soil`, `GET /crop-statistics`, `POST /ingest/weather`, `POST /ingest/satellite`, `POST /soil/ingest`, `POST /crop-statistics/ingest` |
| `/api/equipment` | `equipment.routes.ts` | `GET /listings`, `GET /listings/:id`, `GET /my-listings`, `POST /listings`, `PATCH /listings/:id`, `POST /listings/:id/unavailable`, `POST /rental-requests`, `GET /rental-requests`, `PATCH /rental-requests/:id/status`, `POST /rental-requests/:id/record-expense` |
| `/api/farms` | `farm.routes.ts` | `POST /`, `GET /`, `GET /fields/:fieldId`, `PATCH /fields/:fieldId`, `POST /fields/:fieldId/verify`, `GET /devices/:deviceId/status`, `POST /devices/:deviceId/revoke`, `POST /devices/:deviceId/rotate-token`, `GET /:farmId`, `PATCH /:farmId`, `POST /:farmId/fields`, `GET /:farmId/fields`, `POST /:farmId/devices`, `GET /:farmId/devices` |
| `/api/field-intelligence` | `field-intelligence.routes.ts` | `GET /context`, `POST /recommend`, `POST /action`, `GET /timeline/:fieldId`, `GET /timeline`, `POST /evaluate`, `POST /review`, `GET /reviews`, `GET /history` |
| `/api/finance` | `finance.routes.ts` | `GET /summary`, `POST /expenses`, `POST /revenues`, `POST /inventory`, `POST /inventory/:itemId/movements` |
| `/api/integration` | `integration.routes.ts` | `GET /status`, `GET /farmer-stats/:identifier` |
| `/api/intelligence` | `intelligence.routes.ts` | `GET /overview`, `GET /models`, `GET /assessments`, `POST /evaluate` |
| `/api/iot-data` | `iot.routes.ts` | `POST /`, `POST /control`, `POST /actuator-ack`, `GET /actuator-state`, `GET /commands`, `GET /`, `GET /history` |
| `/api/knowledge` | `knowledge.routes.ts` | `GET /` |
| `/api/marketplace` | `marketplace.routes.ts` | `GET /listings`, `GET /listings/:id`, `GET /my-listings`, `POST /listings`, `PATCH /listings/:id`, `POST /listings/:id/archive`, `PATCH /listings/:id/moderation`, `POST /enquiries`, `GET /enquiries`, `PATCH /enquiries/:id/status`, `POST /enquiries/:id/record-expense` |
| `/api/operations` | `operations.routes.ts` | `GET /overview`, `GET /cycles`, `POST /cycles`, `PATCH /cycles/:cycleId`, `POST /cycles/:cycleId/growth-stage`, `GET /activities`, `POST /activities`, `PATCH /activities/:activityId`, `DELETE /activities/:activityId` |
| `/api/reports` | `report.routes.ts` | `GET /history`, `GET /:reportId`, `GET /:reportId/pdf`, `POST /preview`, `POST /generate` |
| `/api/scheduler` | `scheduler.routes.ts` | `GET /health`, `POST /run-now`, `GET /jobs`, `POST /jobs`, `PATCH /jobs/:id`, `POST /jobs/:id/cancel` |

## External ML Service (`https://agriflux-ml.onrender.com`, ONNX CPU)

| Method | Path | Auth | Notes |
|---|---|---|---|
| `GET` | `/health` | Public | Liveness & checkpoint presence |
| `GET` | `/ready` | Public | Integrity verification (`ready`, `integrityVerified`) |
| `GET` | `/model/info` | `X-ML-API-Key` | Model metadata (`401` without valid key) |
| `POST` | `/predict/disease` | `X-ML-API-Key` | Auth middleware runs **before** multipart validation (`401` on missing/invalid key) |

> **Note:** Rice yield candidate model (`random_forest__lag_only`, `tn-rice-yield-v1`) is **not** exposed on the FastAPI ML service.
