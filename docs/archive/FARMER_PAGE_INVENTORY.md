# AgriFlux — Farmer Page Inventory

**Audit Baseline HEAD:** `df3f65d644d4f57afc30cddbc4f40b30ab9d5d65`  
**Scope:** All Farmer-accessible routes in `Frontend/src/App.tsx` (lines 115–285).  
**Safety Note:** Audit only — zero routes deleted. All consolidation actions await user approval.

| # | Canonical Route | Alias Routes | Component | Lines | Real API Dependencies | Existing Charts | Status / Overlap | Recommendation |
|---|---|---|---|---:|---|---|---|---|
| 1 | `/dashboard` | `/app` (redirect) | `Dashboard.tsx` | 1,433 | `/api/dashboard/overview`, `/api/environmental/weather/live`, `/api/finance/summary`, `/api/dashboard/alerts` | AreaChart, BarChart, ComposedChart, PieChart | Approved in Phases 04.1–04.3. | **KEEP** |
| 2 | `/farms` | — | `FarmManagement.tsx` | 1,530 | `/api/farms`, `/api/farms/:id/fields`, `/api/farms/:id/devices`, device rotate/revoke | None (Leaflet maps) | Transformed in Phase 05.1. Real 5-step wizard & CRUD. | **KEEP** |
| 3 | `/operations` | — | `FarmOperations.tsx` | 851 | `/api/operations/overview`, `/api/operations/cycles`, `/api/operations/activities` | None | Real cultivation & activity tracking. Overlaps slightly with `/schedules`. | **KEEP** |
| 4 | `/finance` | — | `Finance.tsx` | 402 | `/api/finance/summary`, `/api/finance/expenses`, `/api/finance/revenues`, `/api/finance/inventory` | None | Real INR expense/revenue/inventory ledger. | **KEEP** |
| 5 | `/intelligence` | — | `PredictiveIntelligence.tsx` | 497 | `/api/intelligence/overview`, `/api/intelligence/evaluate` | None | Real model registry, readiness gates, risk snapshots. Dense text layout. | **KEEP** (rework UI) |
| 6 | `/disease-diagnosis` | — | `DiseaseDiagnosis.tsx` | 571 | `/api/disease/status`, `/api/disease/predict`, `/api/disease/history`, `/api/disease/advisory/:cls` | None | Real EfficientNet-B0 leaf disease screening + TNAU guidance. | **KEEP** (rework UI) |
| 7 | `/reports` | — | `Reports.tsx` | 452 | `/api/reports/preview`, `/api/reports/generate`, `/api/reports/history`, `/api/reports/:id/pdf` | None | Real report preview/PDF generation & history. | **KEEP** (rework UI) |
| 8 | `/crop-health` | `/crop-health-monitoring` | `CropHealthMonitoring.tsx` | 316 | `/api/environmental/satellite/ndvi`, `/api/environmental/satellite/stac/search` | None | Real Sentinel-2 L2A STAC & NDVI viewer. Duplicate alias route. | **KEEP** canonical `/crop-health`; **REDIRECT** alias |
| 9 | `/soil` | `/soil-advisor`, `/soil-intelligence` | `SoilAdvisor.tsx` | 1,188 | `/api/disease/status`, `/api/disease/predict`, `/api/disease/history` (plant mode only) | None | Plant mode duplicates `/disease-diagnosis`. Soil mode is manual input calculator. | **KEEP** canonical `/soil` for soil inputs; **CONSOLIDATE** plant scan tab into `/disease-diagnosis`; **REDIRECT** aliases |
| 10 | `/market` | `/market-analysis` | `MarketAnalysis.tsx` | 407 | `/api/environmental/market/prices` | BarChart, LineChart | Real AGMARKNET / CEDA records + CSV export. Duplicate alias route. | **KEEP** canonical `/market`; **REDIRECT** alias |
| 11 | `/knowledge` | — | `KnowledgeCentre.tsx` | 110 | `/api/knowledge` | None | Real verified reference guides (TNAU, FAO, ICAR). Needs topic chips & cards. | **KEEP** (rework UI) |
| 12 | `/book-consultation` | — | `BookConsultation.tsx` | 534 | `POST /api/consultations/book` | None | Contains static expert cards & silent `localStorage` fallback on API failure. | **KEEP** route (remove fake fallback; load real bookings from `/api/consultations/my-bookings`) |
| 13 | `/crop-switching` | `/crop-resilience` | `CropSwitchingAdvisor.tsx` | 406 | None (static `CROPS_DB` rules + simulated 900ms delay) | None | Client-side rule heuristics; no backend ML/data API. Duplicate alias route. | **CONSOLIDATE** into `/intelligence` tab (proposal); **REDIRECT** alias after approval |
| 14 | `/irrigation` | `/irrigation-intelligence` | `IrrigationIntelligence.tsx` | 586 | None directly in page (check shared hooks/services) | AreaChart, BarChart | Scheduling UI with charts. Duplicate alias route. | **KEEP** canonical `/irrigation`; **REDIRECT** alias |
| 15 | `/land-intelligence` | — | `LandIntelligence.tsx` | 585 | None directly in page | None | Standalone imagery/valuation UI; overlaps conceptually with `/crop-health` & `/farms`. | **CONSOLIDATE** evaluation pending user approval |
| 16 | `/marketplace` | — | `Marketplace.tsx` | 917 | `/api/farms`, `/api/marketplace/listings`, `/api/marketplace/enquiries` | None | Real CRUD marketplace & expense linking. | **KEEP** |
| 17 | `/equipment-rental` | — | `EquipmentRental.tsx` | 765 | `/api/equipment/listings`, `/api/equipment/my-listings`, `/api/equipment/rental-requests` | None | Real rental request CRUD & expense linking. Distinct workflow from `/marketplace` produce. | **KEEP** (or tab inside Commerce hub after approval) |
| 18 | `/subsidies` | `/government-subsidies` | `GovernmentSubsidies.tsx` | 317 | None (curated reference list) | None | Reference directory. Duplicate alias route. | **KEEP** canonical `/subsidies`; **REDIRECT** alias |
| 19 | `/schedules` | — | `Schedules.tsx` | 390 | `/api/scheduler/jobs` | None | Real backend scheduler job management. Distinct from manual cultivation activities. | **KEEP** (or link closely with `/operations`) |
| 20 | `/investors` | `/investors-hub` | `InvestorsHub.tsx` | 397 | None | None | Not in farmer sidebar since Phase 04.1; duplicate alias route. | **REMOVE** or move to separate stakeholder role after approval |
| 21 | `/settings` | — | `Settings.tsx` | 897 | Shared auth/theme/i18n | None | Account preferences & settings. | **KEEP** |
| 22 | `/about` | — | `About.tsx` | 131 | None | None | Platform info; placed above Settings per user request. | **KEEP** |
