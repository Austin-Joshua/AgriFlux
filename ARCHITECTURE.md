# AgriFlux — System Architecture (`ARCHITECTURE.md`)

## Verified Current Architecture

```text
React 18 + Vite 5 + TypeScript + Tailwind + i18next (6 languages)
        │  REST (JWT Bearer) + Socket.IO (JWT / per-device token, scoped rooms)
        ▼
Express 4 + TypeScript API Gateway (Backend/src/server.ts)
  ├── /api/auth                JWT HS256, bcrypt, RBAC, OTP, Firebase social login
  ├── /api/farms               Farm, Field, Device CRUD, provisioning, revoke, rotate
  ├── /api/iot-data            Per-device ingestion, safety-interlock control, ACK, commands
  ├── /api/field-intelligence  Closed-loop FAO-56/ICAR decision engine & agronomist review
  ├── /api/assistant           Gemini 3.5 Flash Lite (Interactions API) + RAG + 10 tools
  ├── /api/environmental       Registry, Open-Meteo CSV + live forecast, AGMARKNET market prices, Sentinel-2 math, Soil, DES APY
  ├── /api/consultations       Farmer ↔ Agronomist bookings with slot conflict protection
  ├── /api/blockchain          Single-service SHA-256 Merkle audit ledger (MongoDB-persisted)
  └── /api/integration         Timing-safe X-Integration-Key external stats API
        │
        ├── MongoDB Atlas (cluster0.x04bfe7.mongodb.net / db: agriflux)
        │     Models: User, Farm, Field, Device, ActuatorCommand, IoTReading,
        │             IoTAggregate, FieldRecommendation, Conversation, Consultation,
        │             Report, BlockchainBlock, HistoricalWeather, SatelliteObservation,
        │             SoilObservation, CropProductionStatistic
        │
        ├── External AI Provider: Google Gemini API (@google/genai v3.12.0)
        │     Model: gemini-3.5-flash-lite (Interactions API, native function calling)
        │     Optional local dev fallback (opt-in only): Ollama (e.g. qwen3:4b)
        │
        └── [Planned Phase 4–5] Python FastAPI ML Microservice
              - Paddy/Crop Disease Detection (EfficientNet-B0 / MobileNetV3)
              - Crop Yield Regression (XGBoost / Random Forest + P10/P50/P90)
```

## Key Architectural Guarantees
- **WebSocket Isolation:** Unauthenticated Socket.IO handshakes are rejected. Connections join scoped rooms (`user:${id}`, `role:${role}`, `field:${fieldId}`, `device:${deviceId}`). Global telemetry/control broadcasts are eliminated.
- **Unified Irrigation Safety:** Both REST and WebSocket pump controls invoke `issueActuatorCommand()`, enforcing fresh telemetry (`<15m`), role-based override restrictions, and persistent `ActuatorCommand` lifecycle (`REQUESTED → VALIDATED → SENT → ACKNOWLEDGED / REJECTED / EXPIRED / FAILED`).
- **Historical IoT Lifecycle:** Silent 30-day TTL on `IoTReading` was removed. Rollup archival into `IoTAggregate` (`hourly`/`daily`) is idempotent and verifies persisted counts before any deletion.
- **AI Grounding:** `assistant.service.ts` exposes 10 allowlisted tools with ownership enforcement, bounded tool-call iterations (`MAX_TOOL_ITERATIONS=5`), duplicate-call skipping, and verified RAG citations (`assistant-knowledge.ts`).

## Sprint A & Copernicus STAC Updates (2026-12-24)
- **Farm/Field/Device UI (`/farms`):** `FarmManagement.tsx` consumes existing M2 endpoints plus `PATCH /api/farms/:farmId` and `PATCH /api/farms/fields/:fieldId` with strict WGS84 GeoJSON `Polygon` validation (`validateGeoJsonPolygon`).
- **Shared Field Context:** `FieldSelector.tsx` + `utils/geo.ts` (`computeBoundaryCentroid`) provides real persisted farm/field selection across `Dashboard`, `SoilAdvisor`, `AIAssistantChat`, `IrrigationIntelligence`, `ClimateRisk`, and `CropHealthMonitoring`.
- **Copernicus STAC Service:** `Backend/src/services/copernicus-stac.service.ts` queries `COPERNICUS_STAC_URL` (backend-only) for `sentinel-2-l2a` scenes with `10m` cache, retry/timeout, and `SatelliteObservation` `Sentinel-2C` + sparse `{ fieldId, productIdentifier }` dedup support.
- **Disease Inference Hardening:** Route-scoped `15mb` JSON parser on `/api/disease/predict` (`50kb` global), `canUserAccessField()` check, `hmac.compare_digest()`, strict `MAX_IMAGE_PIXELS`, decoded format verification, quality gate, and split-val temperature scaling (`T=1.1625`, thr `0.70`).

## Sprint D Phase C — CDSE Statistical API Architecture (2026-12-24)
- **Approach Selected:** CDSE Sentinel Hub Statistical API (`POST https://sh.dataspace.copernicus.eu/statistics/v1`) with single-flight OAuth2 `client_credentials` token caching — avoids 300 MB JP2 downloads and GDAL dependencies on Render.
- **Paddy Water Policy:** `SCL=6` (water) is intentionally **not masked** because flooded paddy cultivation legitimately exhibits standing water during vegetative growth.
