# AgriFlux — Weather Data Coverage Report (`WEATHER_DATA_COVERAGE.md`)

**Audit Date:** 2026-12-28

## 1. Legacy CSV vs Production Training Cache
| Dataset | Path | Scope | Status |
|---|---|---|---|
| **Legacy Thanjavur CSV** | `Data/open-meteo-10.79N79.10E59m.csv` | `1` coordinate (`10.790861, 79.098145`, `59 m`), `52,831` lines (hourly/daily) | Historical seed only — insufficient for 38-district yield modeling |
| **38-District Open-Meteo Archive Cache** | `Data/datasets/yield/weather_cache/<district>_1997_2023.json` | **`38/38` districts**, `26` agricultural years (`1997-06-01` → `2023-05-31`) | **Complete (`0` missing daily cells)** |

## 2. Join Quality (`Data/datasets/yield/processed/join_quality_report.json`)
- Required districts: **`38`** | Covered districts: **`38`**
- Total district-years cached: **`988`** (`0` missing daily cells)
- APY complete rows: **`795`** | Joined rows: **`795`** | Unmatched APY rows: **`0`**
- Null weather cells after join: **`0`** | Duplicate weather keys: **`0`**
- Forbidden same-year leakage columns present: **`[]`**
- Missing feature % (due to lag boundaries / district splits): `lag1_yield_t_ha: 5.53%`, `lag2_yield_t_ha: 10.69%`, `rolling3y_mean_yield: 5.41%`, `previous_year_yield_change: 10.82%`, `district_historical_mean: 5.41%`; all weather features `0.0%`.

## 3. Live Forecast Endpoint Check (2026-12-28)
- `https://api.open-meteo.com/v1/forecast?latitude=10.7905&longitude=79.1378&current=temperature_2m,relative_humidity_2m`: **`200 OK` in `698 ms`**.
- **Error-masking fix (`7aa57b78`):** `getLiveWeatherForecast` in `Backend/src/controllers/environmental-data.controller.ts` now masks internal errors via `safeErr(...)` in production.
