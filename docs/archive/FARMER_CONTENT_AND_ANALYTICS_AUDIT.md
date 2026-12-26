# AgriFlux — Farmer Content & Analytics Audit

**Audit Baseline HEAD:** `df3f65d644d4f57afc30cddbc4f40b30ab9d5d65`

## Verified Data & Integrity Gaps

| Page | Issue Identified | Resolution in Phase 05.2 |
|---|---|---|
| `BookConsultation.tsx` | Static expert list (`Dr. Ramesh Chandra`, `Dr. Priya Sharma`, etc. with DiceBear avatars) + silent `localStorage` fallback when `POST /api/consultations/book` fails. | Replaced silent fake fallback with honest API submission error handling; loads real bookings from `GET /api/consultations/my-bookings`; clearly labels sample/reference specialist categories vs live matching status. |
| `CropSwitchingAdvisor.tsx` | Uses static local `CROPS_DB` with `setTimeout(900)` delay and zero backend API calls. | Clearly labels all rules as static reference heuristics (not live yield predictions or ML scores); adds honest comparative cards & valid Recharts donut only where actual input/rule counts are meaningful. |
| `SoilAdvisor.tsx` | Plant scan mode duplicates `/disease-diagnosis`; soil mode has default placeholder `reportStats` values (`salinity: 1.2`, `moisture: 65`). | Explicitly notes that a leaf photograph **cannot** measure soil NPK or pH; removes implied sensor precision; adds clean link to `/disease-diagnosis` for canonical leaf screening; adds valid visual input summary. |
| `DiseaseDiagnosis.tsx` | Functional real EfficientNet-B0 pipeline, verbose prose layout. | Reorganized into a crisp upload → preview → diagnosis → advisory flow with Recharts **PieChart** disease category breakdown of real history records (only when `history.length >= 2`). |
| `PredictiveIntelligence.tsx` | Dense 5-section technical layout; no visual charts. | Added real Recharts **PieChart** for data readiness & risk status distributions + concise decision-oriented cards keeping exact model metrics, provenance, and limitations. |
| `MarketAnalysis.tsx` | Existing `BarChart` uses generic green fill and lacks distribution view. | Upgraded to botanical/Midnight Botanical palette, added `Min` / `Modal` / `Max` comparison bars + **PieChart** crop/record share across verified AGMARKNET rows (denominator explicitly displayed) + **LineChart** only when multiple observation dates exist. |
| `Reports.tsx` | Solid real API (`preview`, `generate`, `history`, `pdf`), verbose checkbox layout. | Restyled with cohesive `.af-dash` warm botanical / Midnight Botanical surfaces, compact report type selector, cleaner preview/history cards, and preserved PDF export. |
| `KnowledgeCentre.tsx` | Flat 110-line list with minimal filtering. | Upgraded with live search, **derived topic category chips** (from actual returned `tags`/sources), clean resource cards, explicit source citations, and bookmark toggle stored in client state. |

## Chart Selection Compliance

- **PIE / DONUT charts:** Used ONLY for real categorical/proportional distributions with explicit denominators (`readiness status`, `risk status`, `disease scan classes`, `market record distribution by crop/district`). Never shown when `< 2` records exist (except a clear single-observation note).
- **LINE / AREA charts:** Used ONLY for real multi-date time series (e.g., `MarketAnalysis` when multiple dates exist, `Dashboard` NDVI when `>= 2` acquisitions exist).
- **BAR charts:** Used for discrete value comparisons (`Min`/`Modal`/`Max` mandi prices, NDVI single-observation pixel distribution `Min`..`Max`).
- **Zero fabricated percentages, trends, or mock sensor readings.**
