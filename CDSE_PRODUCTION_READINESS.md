# AgriFlux — CDSE Production Readiness (`CDSE_PRODUCTION_READINESS.md`)

**Audit Date:** 2026-12-28  
**Verdict:** **LIVE-VERIFIED LOCALLY — READY FOR CONTROLLED PRODUCTION** (pending Render env var confirmation and persisted Atlas observation verification).

## Evidence Summary
- **Real Satellite Validation:** **PASS** — CDSE OAuth2 (`200 OK`, `921 ms`), STAC scene discovery (`200 OK`, `624 ms`, 5 real `S2B_MSIL2A` scenes), and Sentinel Hub Statistical API (`200 OK`, `1,923 ms`, 5 real 10 m NDVI intervals on real Atlas Polygon field `Austin Farm`).
- **Zero Fabricated Data:** Missing boundaries return `400`, unauthorized cross-farmer field access returns `403`, empty imagery returns `status: "no_valid_imagery"` with `persistedCount: 0`.
- **Rate Limiting:** `cdseLimiter` in `environmental-data.routes.ts` caps `/satellite/stac/search` and `/satellite/ndvi/process` at `20 req / 10 min` per authenticated user.
- **Error Masking:** `searchCopernicusScenes` and `getSatelliteNDVI` use `safeErr(...)` in production (`7aa57b78`).

## Remaining Production Check
1. Confirm `CDSE_CLIENT_ID`, `CDSE_CLIENT_SECRET`, and `COPERNICUS_STAC_URL` are set in the deployed **Render** backend environment.
2. Trigger one authenticated `POST /api/environmental/satellite/ndvi/process` call against the deployed backend for `Austin Farm` and confirm documents persist in Atlas `satelliteobservations` (currently `0` rows).
