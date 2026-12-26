# AgriFlux — Farmer Route Consolidation Proposal

> **Status:** PROPOSAL ONLY — **No routes or pages have been deleted or redirected.**  
> All actions below require explicit user approval before execution.

## Summary of Findings

- **22 distinct Farmer-accessible page components**, exposed across **29 route paths** (7 alias duplicates).
- **Primary real overlap:** `SoilAdvisor.tsx` Plant mode duplicates `DiseaseDiagnosis.tsx` (`/api/disease/*` calls), and `CropSwitchingAdvisor.tsx` is a static rule engine with no backend API that belongs inside the decision-support workflow of `PredictiveIntelligence.tsx`.
- **Separate real backend workflows (do NOT delete blindly):** `FarmOperations` (`/api/operations/*`), `Schedules` (`/api/scheduler/jobs`), `Marketplace` (`/api/marketplace/*`), and `EquipmentRental` (`/api/equipment/*`) all back distinct backend collections and controllers.

## Consolidation Matrix

| Page / Route | Current Purpose | Actual Functionality | Overlap | Proposed Action | Destination (If Consolidated) | Features That Must Be Preserved | Risk of Removal |
|---|---|---|---|---|---|---|---|
| `/crop-health-monitoring` | Alias | Renders `CropHealthMonitoring` | 100% duplicate of `/crop-health` | **REDIRECT** | `/crop-health` | Bookmarked links, search entries | Low (with `<Navigate replace />`) |
| `/soil-advisor`, `/soil-intelligence` | Aliases | Render `SoilAdvisor` | 100% duplicate of `/soil` | **REDIRECT** | `/soil` | Bookmarked links | Low (with `<Navigate replace />`) |
| `/soil` (Plant Scan tab) | Leaf scan inside Soil page | Calls `/api/disease/status`, `/predict`, `/history` | Duplicates `/disease-diagnosis` | **CONSOLIDATE** | `/disease-diagnosis` | Rice leaf upload, history, advisory links | Medium (keep deep link notice inside `/soil`) |
| `/crop-resilience` | Alias | Renders `CropSwitchingAdvisor` | 100% duplicate of `/crop-switching` | **REDIRECT** | `/crop-switching` | Bookmarked links | Low |
| `/crop-switching` | Crop switch rules | Local static `CROPS_DB` rules, no backend API | Conceptual decision-support overlap with `/intelligence` | **CONSOLIDATE** | Tab inside `/intelligence` | Static drought/heat reference rules with honest disclaimer | Low |
| `/irrigation-intelligence` | Alias | Renders `IrrigationIntelligence` | 100% duplicate of `/irrigation` | **REDIRECT** | `/irrigation` | Bookmarked links | Low |
| `/government-subsidies` | Alias | Renders `GovernmentSubsidies` | 100% duplicate of `/subsidies` | **REDIRECT** | `/subsidies` | Bookmarked links | Low |
| `/market-analysis` | Alias | Renders `MarketAnalysis` | 100% duplicate of `/market` | **REDIRECT** | `/market` | Bookmarked links | Low |
| `/investors-hub` | Alias | Renders `InvestorsHub` | 100% duplicate of `/investors` | **REDIRECT** | `/investors` | Bookmarked links | Low |
| `/investors` | Investor hub | Static hub UI, no backend API, removed from Farmer sidebar | Not part of smallholder farmer workflow | **REMOVE** (from Farmer role) | Separate public/partner route if needed | Keep code intact if stakeholder demo needed | Low |
| `/land-intelligence` | Land boundary/valuation UI | No direct backend API call detected in page component | Conceptual overlap with `/farms` polygon editor & `/crop-health` NDVI | **CONSOLIDATE** (after review) | Tab inside `/farms` or `/crop-health` | Spatial methodology explanation | Medium — verify no demo dependency |
| `/equipment-rental` | Equipment sharing CRUD | Distinct `/api/equipment/*` listings, requests, expense linking | Shares commerce theme with `/marketplace` | **KEEP** (optionally group under Commerce tab) | Stay at `/equipment-rental` | Full rental lifecycle & expense recording | High if deleted |
| `/schedules` | Automated reminders & jobs | Distinct `/api/scheduler/jobs` backend CRUD | Related to `/operations` activities | **KEEP** (optionally cross-link from `/operations`) | Stay at `/schedules` | Backend job scheduling & status controls | High if deleted |
| `/book-consultation` | Expert consultation | `POST /api/consultations/book`, plus static experts list & localStorage fallback | No overlap | **KEEP** (fix honesty: remove fake availability & local fallback) | Stay at `/book-consultation` | Real booking POST & my-bookings history | High if deleted |
| `/knowledge`, `/reports`, `/finance`, `/farms`, `/dashboard`, `/disease-diagnosis`, `/intelligence`, `/market`, `/operations`, `/settings`, `/about` | Core Farmer pages | Backed by real APIs or core UX | None | **KEEP** | Canonical routes | All existing capabilities | Critical |

## Approval Gate

No routes have been removed or redirected. After reviewing this proposal, confirm which `REDIRECT`, `CONSOLIDATE`, or `REMOVE` actions to execute in the follow-up cleanup phase.
