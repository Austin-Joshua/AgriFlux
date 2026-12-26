# AgriFlux — Project Consolidation Report (`PROJECT_CONSOLIDATION_REPORT.md`)

**Branch:** `main` (`HEAD == origin/main == 13786668`)  
**Mode:** Local cleanup, audit, documentation consolidation & verification (no commits, pushes, deploys, or production DB writes).

## What Was Accomplished

1. **Full Repository Inventory & Asset Audit:** Mapped file counts, extensions, largest artifacts, duplicates, and all 61 pre-existing Markdown docs.
2. **Confirmed Dead Code Removal (9 files, ~6.0 MB / ~3,797 lines):** Removed 7 unreferenced Frontend source files (including unused simulation hook `useRealisticData.ts`) and 2 exact-duplicate unreferenced favicons (`favicon.svg`, `favicon.png`). Preserved `AIAssistantChat.tsx` (asserted by `auth.test.ts`) and `InvestorsHub.tsx` (explicitly preserved on disk).
3. **`.gitignore` Hardening:** Added `__pycache__/`, `*.py[cod]`, `.pytest_cache/`, `.ruff_cache/`, `Backend/ml/artifacts/`, `*.safetensors`, and `*.joblib`.
4. **Canonical Documentation Suite (10 reports in `docs/`):**
   - [`PROJECT_CONSOLIDATION_REPORT.md`](./PROJECT_CONSOLIDATION_REPORT.md)
   - [`DEAD_CODE_AUDIT.md`](./DEAD_CODE_AUDIT.md)
   - [`DIRECTORY_STRUCTURE.md`](./DIRECTORY_STRUCTURE.md)
   - [`DOCUMENTATION_INDEX.md`](./DOCUMENTATION_INDEX.md)
   - [`ROUTE_MAP.md`](./ROUTE_MAP.md)
   - [`API_ENDPOINT_MAP.md`](./API_ENDPOINT_MAP.md)
   - [`DATA_PROVENANCE.md`](./DATA_PROVENANCE.md)
   - [`YIELD_DATA_DEPENDENCY_REPORT.md`](./YIELD_DATA_DEPENDENCY_REPORT.md)
   - [`STORAGE_AND_ARTIFACT_AUDIT.md`](./STORAGE_AND_ARTIFACT_AUDIT.md)
   - [`REGRESSION_TEST_REPORT.md`](./REGRESSION_TEST_REPORT.md)
5. **Verified ML & Data Posture:**
   - **Disease (`efficientnet_b0-paddy-v1`):** Live, unchanged, verified (`94.84%` acc, `97.53%` selective acc).
   - **Weather Cache:** `38 / 38` districts complete & SHA-256 verified (`360,848` daily rows; `0` API calls needed).
   - **Yield (`random_forest__lag_only`):** **HOLD** (API remains disabled pending season-specific DES APY exports with preserved headers).
6. **Full Regression Pass:** Backend (`lint`, `build`, `233/233` tests), Frontend (`lint`, `build`, `2,660` modules), 6-locale parity (`2,321` keys each), and ML (`104/104` pytest) all **PASS**.

## Pending Owner Decisions (Not Executed Automatically)

1. **Review:** 19 untracked root `*.md` phase reports have been archived safely into `docs/archive/` (zero deletions).
2. **Untrack** the 5 legacy committed `.pyc` files using the `git rm --cached` command in [`STORAGE_AND_ARTIFACT_AUDIT.md`](./STORAGE_AND_ARTIFACT_AUDIT.md).
3. Decide whether to remove unused `@react-oauth/google` from `Frontend/package.json` and root `download_dataset.py`.
4. Commit and push the cleanup + `docs/` consolidation reports when ready.
