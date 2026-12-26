# Yield Data Source Audit — AgriFlux Phase 06

**Classification:** `PASS WITH WARNINGS` (crop and season metadata are `user_confirmed`, not independently embedded inside the raw HTML-exported `.xls`).

## Raw File Verification (Recalculated Directly from Disk)

- **File:** `Data/datasets/yield/raw/apy_query_report.xls`
- **Format:** HTML table exported as `.xls` (`<table border="2px" id="apyreport" ...>`)
- **Size:** `178,892` bytes
- **SHA-256:** `a25838c65f40d66ab010a890eab99ce4273cb0ea973f7c02650b77064cfdaa45`
- **Source Portal:** DES India APY Query Report (`https://data.desagri.gov.in/website/apy-query-report-web`)

## Embedded Term Verification

| Search term | Matches inside raw HTML | Finding |
|---|---:|---|
| `Tamil Nadu` | `38` | Independently confirmed in row cells |
| `Rice` / `Paddy` | `0` / `0` | **NOT embedded** in HTML headers/cells |
| `Whole Year` | `0` | **NOT embedded** |
| `Kharif` / `Rabi` / `Autumn` / `Summer` / `Winter` | `0` each | **NOT embedded** |
| `Crop` / `Season` | `0` / `0` | **NOT embedded** |

Therefore, provenance is honestly recorded as `selection_metadata_source: "user_confirmed"` (`State=Tamil Nadu`, `Crop=Rice`, `Season=Whole Year`). AgriFlux does **not** claim the crop/season selection is independently proven by the file header alone.

## Units & Range Reconciliation (Recalculated from `apy_observations.csv`)

- **Column units (from table sub-headers):** `Area( Ha. )`, `Production (Tonnes)`, `Yield (Ton./Ha.)`
- **Districts:** `38` unique (after normalizing `The nilgiris` → `The Nilgiris`, `Thenkasi` → `Tenkasi`)
- **Agricultural years:** `26` (`1997-98` through `2022-23`)
- **Total district-year cells:** `988` (`0` duplicate keys)
- **Status breakdown:**
  - `complete`: `786`
  - `complete_extreme_yield`: `9` (`yield < 0.5` or `> 6.5` t/ha; retained & flagged)
  - `partial`: `4` (excluded from target rows)
  - `empty`: `189` (pre-formation years or unreported)
- **Complete rows (`complete` + `complete_extreme_yield`):** `795`
- **Yield range:** `min = 0.0 t/ha` (Chennai `2020-21`, `108 ha`, `0 t`), `max = 9.89 t/ha` (Coimbatore `2008-09`), **`mean = 3.6162 t/ha`**
- **Zero Area rows:** `0` | **Zero Production rows:** `1`
- **Max `|reported_yield - calculated_yield|`:** `0.005 t/ha` (exact 2-decimal rounding tolerance)

## Required Action if Independent Proof Is Desired

To replace `user_confirmed` metadata with a self-documenting export (do not overwrite the original raw file — save separately under `Data/datasets/yield/raw/apy/`):
1. Open `https://data.desagri.gov.in/website/apy-query-report-web`.
2. Select: **State:** `Tamil Nadu`, **District:** `All`, **Crop:** `Rice`, **Season:** `Whole Year` (or season-specific `Kharif`/`Rabi` if upgrading to seasonal modeling), **Year:** `1997-98` to `2022-23`.
3. Export CSV/Excel **and** save a screenshot or query-summary header documenting the selected filters alongside the exported file.
4. For secondary cross-checks, compare state totals against Tamil Nadu Season & Crop Reports (DES TN) without silently mixing definitions.
