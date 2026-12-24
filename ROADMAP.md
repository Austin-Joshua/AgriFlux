# AgriFlux — Prioritized Implementation Roadmap (`ROADMAP.md`)

Phases 0–3 (including MongoDB Atlas persistence and live Gemini `gemini-3.5-flash-lite` verification) are **complete and verified**. Remaining work for HARMONIA27 (Roots to Futures):

## Phase 4 — Crop Disease Detection (Priority 2)
- **Scope:** Replace the random plant scanner in `Frontend/src/pages/SoilAdvisor.tsx` with a real image-inference pipeline.
- **Steps:**
  1. Set up Python ML venv (`torch` / `onnxruntime`, `Pillow`, `scikit-learn`, `numpy`, `pandas`).
  2. Evaluate & prepare Paddy Doctor / PlantVillage dataset with train/val/test split.
  3. Train & evaluate EfficientNet-B0 or MobileNetV3 (confusion matrix, precision, recall, F1, calibration).
  4. Serve via FastAPI (`POST /ml/disease/predict`) with file validation, inconclusive refusal threshold, and saved artifact metadata.
  5. Wire Express proxy route and update `SoilAdvisor.tsx` to display real predictions, alternatives, limitations, and verified IPM guidance.

## Phase 5 — Trained Crop Yield Prediction (Priority 3)
- **Scope:** Upgrade `Backend/src/services/ai.service.ts` + `Frontend/src/pages/YieldPrediction.tsx` from empirical formula to a trained regression model.
- **Steps:**
  1. Inspect exact schemas of `Data/horizontal_crop_vertical_year_report.xls` and `Data/open-meteo-10.79N79.10E59m.csv`.
  2. Train XGBoost / Random Forest baseline with temporal validation (report MAE, RMSE, R² and P10/P50/P90 intervals).
  3. Expose FastAPI `POST /ml/yield/predict` with Express fallback to transparent empirical baseline labeled clearly when out-of-scope.

## Phase 6 — Verified Market Intelligence & Forecasting (Priority 4)
- **Scope:** Remove all `Math.random()` OHLC charts & fake `liveData` badge from `Frontend/src/pages/MarketAnalysis.tsx`.
- **Steps:**
  1. Build backend market provider abstraction (AGMARKNET / `data.gov.in` when API key configured, plus verified cached historical records).
  2. Persist normalized mandi prices in MongoDB with unique `{ crop, market, date }` index.
  3. Add transparent statistical baseline forecast clearly separated from observed historical prices.
  4. Wire `MarketAnalysis.tsx` and add `get_market_prices` tool to the Gemini assistant.

## Phase 7 — Satellite Acquisition & Live Weather Forecast
- **Scope:** Connect real Open-Meteo forecast API (kept separate from historical reanalysis) and Copernicus/STAC Sentinel-2 acquisition pipeline.
- **Steps:**
  1. Wire `Frontend/src/pages/CropHealthMonitoring.tsx` to `/api/environmental/satellite/ndvi` (removing static SVG demo values).
  2. Add live Open-Meteo forecast ingestion with issue/forecast timestamps and freshness labels.
  3. Wire `ClimateRisk.tsx`, `ClimateSimulator.tsx`, and `SoilAdvisor.tsx` to existing backend `/api/ai/*` endpoints.

## Phase 8 — Dashboard Real-Data Provenance (Priority 5)
- **Scope:** Remove `useRealisticData.ts` random KPIs from production `Dashboard.tsx`.
- **Steps:** Label every metric explicitly as `MEASURED`, `HISTORICAL`, `ESTIMATED`, or `SIMULATED` with source, timestamp, and freshness.

## Phase 9 — Hardening, ESP32 Firmware & Release Validation
- Clean duplicate Mongoose index warnings (`BlockchainBlock`, `FieldRecommendation`).
- Update `IoT/esp32_soil_sensor.ino` for HTTPS, per-device token (`x-device-id`), real DHT/BME sensor reads, and actuator ACK loop.
- Deduplicate `signout`/`signOut` keys in all 6 `Frontend/src/i18n/locales/*.json` files.
- Add `npm test` to `.github/workflows/ci.yml`.
- Commit, push, and verify Render production deployment upon explicit user approval.

## Current Sprint Progression (2026-12-24)
- [x] **Sprint A — Farm, Field & Device Foundation** (`/farms`, GeoJSON validation, `FieldSelector` wired into all 7 pages, live Atlas verified).
- [x] **Phase 4 Hardening** (split-val calibration, route-scoped upload limit, ownership & quality gates, history UI, live E2E verified).
- [x] **Copernicus STAC Discovery** (live `sentinel-2-l2a` search verified locally; pending CDSE credentials for raster download & Render deployment).
- [ ] **Sprint B — AI Copilot Intelligence** (awaiting approval).
- [ ] **Sprint C — Market Intelligence** (pending `DATA_GOV_IN_API_KEY` / provider verification).
- [ ] **Sprint D — Satellite Raster NDVI Processing** (pending CDSE S3/OAuth credentials).
- [ ] **Sprint E — Unified Crop Monitoring & Real Alerts** (`SmartAlerts.tsx` migration).
- [ ] **Phase 5 Weather Ingestion & Yield Model Training** (paused until Open-Meteo quota reset `2026-12-25 05:30 IST`).
