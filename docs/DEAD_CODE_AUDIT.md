# AgriFlux — Dead Code & Unused Asset Audit (`DEAD_CODE_AUDIT.md`)

**Method:** Cross-repo static reference scan across `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.css`, `.html`, `.json` (excluding `node_modules`, `dist`, `.git`, `.venv`), verified against test files and route definitions.

## 1. Confirmed Dead Code Removed (9 files, ~6.0 MB)

| File | Size | Lines | Reason |
|---|---:|---:|---|
| `Frontend/src/components/AIDecisionPanel.tsx` | 52,035 B | 1,063 | Zero references across codebase |
| `Frontend/src/components/EnvironmentalIntelligence.tsx` | 56,452 B | 1,103 | Zero references across codebase |
| `Frontend/src/components/ProfitRiskIntelligence.tsx` | 5,179 B | 133 | Zero references across codebase |
| `Frontend/src/hooks/useRealisticData.ts` | 6,185 B | 231 | Zero references; simulation hook contrary to No Fake Intelligence rule |
| `Frontend/src/pages/LandIntelligence.tsx` | 26,974 B | 585 | Replaced by `/farms` redirect; zero references |
| `Frontend/src/pages/MarketAnalysis.tsx` | 23,246 B | 544 | Replaced by `/live-market` redirect; zero references |
| `Frontend/src/services/cache.service.ts` | 3,405 B | 138 | Zero references across codebase |
| `Frontend/public/favicon.svg` | 995,635 B | — | Exact SHA-256 duplicate of `Frontend/public/logo-icon.svg`; zero references |
| `Frontend/public/favicon.png` | 746,598 B | — | Exact SHA-256 duplicate of `Frontend/public/logo-icon.png`; zero references |

## 2. Intentionally Preserved (Not Deleted)

| File | Reason Preserved |
|---|---|
| `Frontend/src/components/AIAssistantChat.tsx` | Referenced directly by `Backend/src/tests/auth.test.ts` (line 194) to verify no speech autoplay/recognition |
| `Frontend/src/pages/InvestorsHub.tsx` | Explicitly marked in `Frontend/src/App.tsx`: `component preserved on disk` (Phase 05.3 decision) |
| `Backend/src/scripts/*.ts` (5 scripts) | Standalone CLI/ops scripts (`seed-demo-accounts.ts`, `ingest-apy.ts`, `ingest-weather.ts`, `audit_decision_matrix.ts`, `verify-durable-persistence.ts`) |
| `download_dataset.py` (root) | Untracked Kaggle download helper (332 B); preserved for user review/archival |

## 3. Dependency & Script Retention Decisions

| Item | File | Status | Reason |
|---|---|---|---|
| `@react-oauth/google` | `Frontend/package.json` | **RETAINED** | Explicitly preserved per owner decision for Google Sign-In compatibility alongside Firebase `signInWithPopup` |
| `mongoose` | root `package.json` | **FLAGGED (Retained)** | Present in root monorepo manifest alongside `Backend/package.json`; keep until root script audit |
| `download_dataset.py` | root | **RETAINED** | Kaggle `paddy-disease-classification` download reproducibility helper (332 B) |

## 4. Duplicate Asset Pairs (Still Active — Preserved)

| SHA-256 (prefix) | Size | Active References |
|---|---:|---|
| `54a9cb0807e7c2a4` | 972.3 KB | `Frontend/public/logo-icon.svg` (`index.html`), `Frontend/src/assets/logo-icon.svg` |
| `72e5d03f4a8d297f` | 729.1 KB | `Frontend/public/logo-icon.png` (9 components), `Frontend/src/assets/logo-icon.png` |
| `28bfd110774cee8d` | 72.3 KB | `Frontend/public/images/knowledge/market_statistics.webp` (`KnowledgeCentre.tsx`), `Frontend/public/images/market/paddy_grain.webp` (`commodityVisuals.ts`) |
