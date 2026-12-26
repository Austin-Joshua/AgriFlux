# Open-Meteo Historical Weather Extraction Manifest — AgriFlux Phase 06

**Classification:** `PASS` (`38/38` valid Tamil Nadu district caches, `0` missing, `0` corrupt).

## Source & License

- **API Endpoint:** Open-Meteo Historical Weather Archive API (`https://archive-api.open-meteo.com/v1/archive`)
- **Reanalysis Model:** ERA5 (centroid/point grid extraction per district; nearest returned grid point recorded in each manifest entry)
- **Attribution / License:** Weather data by Open-Meteo.com (CC BY 4.0) — **non-commercial research/free-tier use**; commercial production deployment requires confirming Open-Meteo licensing/API tier.
- **Spatial Approximation Note:** Single-point district headquarters/centroid grid cells are used (polygon-averaged ERA5 extraction is a future enhancement).

## Coverage & Schema

- **Districts:** `38 / 38` Tamil Nadu districts
- **Date Range:** `1997-06-01` through `2023-05-31` (matching `26` Indian agricultural years `1997-98` to `2022-23`, June–May)
- **Rows per district:** `9,496` daily observations (`360,848` total district-days)
- **Variables (6 daily):**
  - `temperature_2m_mean` (`°C`)
  - `temperature_2m_max` (`°C`)
  - `temperature_2m_min` (`°C`)
  - `precipitation_sum` (`mm`)
  - `et0_fao_evapotranspiration` (`mm`)
  - `relative_humidity_2m_mean` (`%`)
- **Total cache size:** `16,974,490` bytes (`~16.19 MiB`) across `38` JSON files in `Data/datasets/yield/weather_cache/`
- **Missing daily values across all `38` districts × `9,496` days × `6` variables:** `0`

## Final District Completed in Phase 06 (`Virudhunagar`)

- **File:** `Data/datasets/yield/weather_cache/virudhunagar_1997_2023.json`
- **Size:** `446,700` bytes
- **SHA-256:** `eecc45725ac42844bec3465f457c1f0a48410ef6421f9cf3d5c4716f1cec45c3`
- **Requested / Returned Grid:** `(9.5680, 77.9624)` → `(9.595782, 77.926834)`
- **Chunks fetched sequentially (`61.0 s` spacing):**
  - Chunk 1: `1997-06-01..2010-05-31` (`4,748` days, `339` weighted calls) — HTTP `200`
  - Chunk 2: `2010-06-01..2023-05-31` (`4,748` days, `339` weighted calls) — HTTP `200`
- **Merged & verified:** `9,496` daily rows, `0` nulls.

## Quota Usage Summary (Free Tier: `600/min`, `5,000/hr`, `10,000/day`)

| Window | Published Limit | Safety Reserve | Effective Limit | Used After Completion | Remaining |
|---|---:|---:|---:|---:|---:|
| Minute | `600` | `0` | `600` | `339` | `261` |
| Hour | `5,000` | `250` | `4,750` | `678` | `4,072` |
| Day | `10,000` | `500` | `9,500` | `6,780` | `2,720` |

- **Manifest source of truth:** `Data/datasets/yield/weather_cache/progress_manifest.json` (`total_districts=38, valid_cached=38, invalid_or_corrupt=0, missing=0, unexpected_files=[]`).
- **Validation command executed:** `prepare_yield_dataset.py --validate-cache` → `Cache OK: 38/38 valid, 0 missing.`
- **Note on fixed minor bug:** `Backend/ml/yield_model/prepare_yield_dataset.py` line `1491` raised `NameError: name 'fetched' is not defined` after finishing Virudhunagar's merge; fixed to `fetched_districts` / `len(districts) - fetched_districts` and verified with `pytest` (`29 passed`).
