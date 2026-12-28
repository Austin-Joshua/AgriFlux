# AgriFlux — Satellite Integration Audit (`SATELLITE_INTEGRATION_AUDIT.md`)

**Audit Date:** 2026-12-28  
**Branch:** `fix/smoke-review-socket-soil-errors` (`7aa57b78`)  
**Verification Mode:** **LIVE** read-only requests against Copernicus Data Space Ecosystem (CDSE) OAuth2, STAC API, and Sentinel Hub Statistical API using the real registered GeoJSON Polygon field in MongoDB Atlas (no Atlas writes performed; no secrets logged).

## 1. Live External Service Checks (2026-12-28)

| Endpoint / Check | Result | Latency | Notes |
|---|---|---|---|
| **CDSE OAuth2 Token** (`identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token`) | **200 OK** | `921 ms` | `token_type=Bearer`, `expires_in=1800` (single-flight cached with 60s renewal buffer). *(Supersedes stale 2026-12-24 doc note of `401 unauthorized_client`.)* |
| **Copernicus STAC Collection** (`.../collections/sentinel-2-l2a`) | **200 OK** | `1,263 ms` | `sentinel-2-l2a` reachable. |
| **Copernicus STAC Scene Search** (`POST .../search`) | **200 OK** | `624 ms` | Returned **5 real Sentinel-2 L2A scenes** (e.g., `S2B_MSIL2A_20261225T050229_N0513_R119_T44PKT_20261225T084120`, cloud `77.36%`). |
| **CDSE Sentinel Hub Statistical API (`fetchFieldNdviStatistics`)** | **200 OK** | `1,923 ms` | Processed real Atlas Polygon field **`Austin Farm` (`0.3262 ha`)**, `2026-10-01` → `2026-12-28`, `maxCloudCoverage=40`, UTM `10 m` resolution, returned **5 real valid intervals** (`validPixelPercentage: 95.12%`). |

## 2. Implementation Audit Findings
- **Credential & Secret Handling:** `CDSE_CLIENT_ID` and `CDSE_CLIENT_SECRET` stay strictly backend-only; tokens cached in memory (`cachedToken`), never returned or logged.
- **Evalscript (`s2-l2a-ndvi-stat-v1`):** Uses `B04`, `B08`, `SCL`, `dataMask`; masks SCL `0, 1, 3, 8, 9, 10, 11`; **explicitly preserves `SCL=6` (water)** for flooded paddy fields; guards `B08 + B04 > 0.0001`.
- **Error Handling Fix Applied (this branch, commit `7aa57b78`):** `searchCopernicusScenes` in `Backend/src/controllers/environmental-data.controller.ts` now uses `safeErr(...)` instead of returning raw `error.message` in production.
- **Operational Note:** MongoDB Atlas `satelliteobservations` collection currently has `0` persisted documents (`polygonFields: 1`). This proves live API processing works locally, while confirming that persisted production Atlas observations have not yet been generated from Render.
