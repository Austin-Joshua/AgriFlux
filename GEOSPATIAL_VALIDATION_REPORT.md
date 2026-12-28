# AgriFlux — Geospatial Validation Report (`GEOSPATIAL_VALIDATION_REPORT.md`)

**Audit Date:** 2026-12-28

## 1. Real Registered Field Processing (Read-Only Atlas + Live CDSE)
- **Atlas Inventory (`read-only`):** `farms: 1`, `fields: 1`, `polygonFields: 1`.
- **Field Used:** `Austin Farm` (`0.3262 ha`, closed `Polygon`, ring length `5`).
- **Boundary Hash:** `3f7584842729108e` (`processingVersion: s2-l2a-ndvi-stat-v1`, `resolutionMeters: 10`).

| Observation Date (UTC) | Mean NDVI | Median | Min | Max | StdDev | P10 | P90 | Samples | NoData | Valid % | Health Class |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `2026-10-06` | `0.515` | `0.497` | `0.218` | `0.718` | `0.114` | `0.384` | `0.664` | `40` | `1` | `95.12%` | `moderate_vigor` |
| `2026-10-11` | `0.410` | `0.398` | `0.196` | `0.571` | `0.086` | `0.301` | `0.525` | `40` | `1` | `95.12%` | `moderate_vigor` |
| `2026-11-20` | `0.573` | `0.577` | `0.240` | `0.756` | `0.096` | `0.466` | `0.677` | `40` | `1` | `95.12%` | `moderate_vigor` |
| `2026-11-30` | `0.573` | `0.594` | `0.215` | `0.739` | `0.103` | `0.462` | `0.676` | `40` | `1` | `95.12%` | `moderate_vigor` |
| `2026-12-25` | `0.427` | `0.437` | `0.184` | `0.664` | `0.104` | `0.300` | `0.551` | `40` | `1` | `95.12%` | `moderate_vigor` |

*(No records were written to MongoDB Atlas during this read-only audit.)*

## 2. CRS & Polygon Validation Findings
- **Important nuance discovered during audit:** Direct raw Statistical API calls using `CRS84` with `resx: 10, resy: 10` fail with `400 COMMON_EXCEPTION` (`Pixel size of 1638.89 m exceeds limit 1500 m`). The repo's `cdse-statistics.service.ts` correctly projects field Polygons to **UTM meters via `proj4`**, yielding true `10 m` resolution (`40` samples on `0.3262 ha` ≈ `0.40 ha` gridded pixel footprint).
- **Farmer Soil Coordinate Proximity Validation (added in `7aa57b78`):** `validateCoordinatesNearField()` uses Haversine distance + ray-casting point-in-polygon (`<= 2 km` from boundary centroid/vertices, or `<= 5 km` from parent `farm.coordinates`; fields without location return `400`).
- **Automated Test Coverage:** Covered by existing Backend suites (`satellite-processing.test.ts`, `milestone6-copernicus-stac.test.ts`, `sprint-d-cdse-statistics.test.ts` — included in the `48/48` green run) plus `smoke-socket-soil.test.ts`.
