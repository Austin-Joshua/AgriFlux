# AgriFlux — Yield Data Dependency Report (`YIELD_DATA_DEPENDENCY_REPORT.md`)

## Current Model Status: **HOLD (Research Candidate Only — Production API Disabled)**

- **Champion Candidate:** `random_forest__lag_only` (`tn-rice-yield-v1`)
- **Splits (chronological, no leakage):** Train `1997–2016` (`n=589`), Val `2017–2019` (`n=93`), Test `2020–2022` (`n=113`)
- **Metrics:**
  - Validation: `MAE=0.4984`, `RMSE=0.6374`, `R²=0.5851`
  - Test: `MAE=0.3878`, `RMSE=0.5449`, `R²=0.4260`
- **Weather Feature Finding:** Adding whole-year weather degraded validation RMSE across all 3 model families (Ridge, RandomForest, GradientBoosting) compared to `lag_only`.

## Official External Data Dependencies

1. **DES India APY Portal:** `https://data.desagri.gov.in/website/apy-query-report-web`
2. **Tamil Nadu DES:** `https://des.tn.gov.in/en/node/18`

## Why Production Yield API Remains Disabled

1. **Unembedded Query Filters:** The current `apy_query_report.xls` HTML export does not contain embedded `crop=Rice` / `season=Whole Year` filter headers (currently `user_confirmed`).
2. **Whole-Year Aggregation:** Whole-year DES APY figures **cannot** be split or relabeled into Kharif/Rabi seasons. Seasonal modelling requires fresh season-specific official exports with preserved headers.
3. **Sparse & Low-Area Districts:**
   - `6` post-2019 bifurcated districts have only `3` complete rows each (`Chengalpattu`, `Kallakurichi`, `Mayiladuthurai`, `Ranipet`, `Tenkasi`, `Tirupathur`).
   - `Chennai` has only `2` complete rows (`max_area_ha=246.0`) and a `2020-21` urban-minimal `0.0 t/ha` outlier (`Test MAE=1.938`).
4. **No Additional Open-Meteo Calls Needed:** The bottleneck is season-specific DES APY yield data, **not** weather data (`38 / 38` districts cached and SHA-256 verified).

## Unblocking Checklist

1. Download official Kharif/Rabi/Whole-Year Tamil Nadu Rice APY exports from DES preserving filter headers/metadata.
2. Align Open-Meteo daily features strictly to crop-season windows (no re-fetching needed for `1997-06-01` → `2023-05-31`).
3. Add explicit `low_area_advisory` (`cultivated_area_ha < 250`) and `sparse_history` flags to the gated inference contract before enabling any public Yield API.
