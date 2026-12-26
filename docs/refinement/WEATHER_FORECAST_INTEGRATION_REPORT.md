# AgriFlux — Weather Forecast & Pipeline Report (`WEATHER_FORECAST_INTEGRATION_REPORT.md`)

**Date:** `2026-12-26` · **Classification:** **WORKING WITH LIMITATIONS** (upstream Render shared-IP `HTTP 429` risk on cold cache).

- **Two Distinct Weather Pipelines (Never Mixed):**
  1. **Live Forecast (`WeatherIngestionService.fetchLiveWeatherForecast`):** Calls `https://api.open-meteo.com/v1/forecast` with explicit coordinates (`lat`, `lon`).
  2. **Historical Research Cache (`Data/datasets/yield/weather_cache/`):** `38/38` Tamil Nadu districts (`360,848` daily rows, `1997-06-01` → `2023-05-31`, SHA-256 verified locally; **git-ignored**, not shipped inside Render container — explaining the `0/38` production readout).
- **Live Probe Finding:** Direct local call to Open-Meteo returned **`200`**, while Render's shared egress IP returned **`HTTP 429`**, surfacing `HTTP 503` on `/api/environmental/weather/live`.
- **Fix Applied (`Backend/src/services/weather-ingestion.service.ts`):**
  - Rounded cache key from `0.001°` → `0.01°` (~1.1 km) to share quota across nearby queries.
  - Increased fresh TTL `10 min` → **`30 min`**.
  - Added **`24 h` stale-while-revalidate fallback**: when Open-Meteo rate-limits/fails and a real cached forecast exists, returns `success: true, cached: true, stale: true` with original `issueTime` (never fabricated). Returns `503` honestly if no prior real forecast is cached.
