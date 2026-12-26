# AgriFlux — Satellite & NDVI Integration Report (`SATELLITE_NDVI_INTEGRATION_REPORT.md`)

**Date:** `2026-12-26` · **Classification:** **VERIFIED AND WORKING** (for fields with saved WGS84 Polygons & cloud-free passes).

- **Existing Backend Engine:**
  - `Backend/src/services/copernicus-stac.service.ts` — Copernicus STAC scene discovery (`sentinel-2-l2a`).
  - `Backend/src/services/cdse-statistics.service.ts` — Official Sentinel Hub Statistical API (`POST https://sh.dataspace.copernicus.eu/statistics/v1`), OAuth2 single-flight token cache, SCL cloud/shadow/cirrus/snow masking (**preserves `SCL=6` water for flooded paddy fields**), zero-denominator guard (`B08 + B04 <= 0.0001`), formula `NDVI = (B08 - B04) / (B08 + B04)`.
  - `Backend/src/services/satellite-processing.service.ts` — Pixel DN scaling & persistence into `SatelliteObservation`.
  - `Backend/src/controllers/environmental-data.controller.ts` — `processFieldSatelliteNdvi` (`POST /api/environmental/satellite/ndvi/process`) with ownership check, Polygon check, idempotent upsert by `productIdentifier`.
- **Root Cause Found & Fixed:** `Frontend/src/pages/CropHealthMonitoring.tsx` previously called only `stac/search` and never exposed `ndvi/process`. Now exposes **"Calculate Field NDVI"** button for any selected Polygon field and immediately refreshes persisted observations.
- **Credential Check (Live, Redacted):** `CDSE_CLIENT_ID` & `CDSE_CLIENT_SECRET` in `Backend/.env` exchanged cleanly against `identity.dataspace.copernicus.eu` → **`HTTP 200` (`tokenReceived: true`, `expiresIn: 1800s`)**.
- **Honest Limits:** Requires a saved field Polygon (centroid alone is rejected), cloud-free Sentinel-2 passes, and `>= 2` valid dates for trend deltas (never fabricated). Confirm `CDSE_CLIENT_ID` / `CDSE_CLIENT_SECRET` are also configured on Render before testing NDVI in production.
