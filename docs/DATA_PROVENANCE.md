# AgriFlux — Data Provenance (`DATA_PROVENANCE.md`)

## 1. Open-Meteo Historical Weather Cache

- **Location:** `Data/datasets/yield/weather_cache/` (Git-ignored)
- **Coverage:** **38 / 38** Tamil Nadu districts (`*_1997_2023.json`) + `progress_manifest.json` + `.chunks/`
- **Date Range:** `1997-06-01` → `2023-05-31` (`9,496` daily rows per district; `360,848` total daily observations)
- **Variables:** `temperature_2m_mean`, `temperature_2m_max`, `temperature_2m_min`, `precipitation_sum`, `et0_fao_evapotranspiration`, `relative_humidity_2m_mean`
- **Integrity:** `38 / 38` SHA-256 matches vs `Backend/ml/artifacts/candidates/rice-yield-v1/model_metadata.json`; `0` missing dates, `0` duplicates, `0` nulls, `0` non-finite values.
- **Additional API Calls Needed:** **None** (cache is complete and verified offline; Virudhunagar untouched).

## 2. DES APY Yield Dataset

- **Raw Source:** `Data/datasets/yield/raw/apy_query_report.xls` (`178,892` bytes, HTML table export)
- **SHA-256:** `a25838c65f40d66ab010a890eab99ce4273cb0ea973f7c02650b77064cfdaa45`
- **Coverage:** `38` districts × `26` agricultural years (`1997-98` → `2022-23`, June–May)
- **Completeness:** `799` long rows (`795` complete numeric, `4` partial, `189` empty cells in `988` grid); `0` duplicate `(district, year_start)` pairs.
- **Provenance Sidecar:** `Data/datasets/yield/metadata/des_apy_provenance.json`
  - `state_tamil_nadu`: embedded (`true`)
  - `crop_rice` / `season_whole_year`: `user_confirmed` (`embedded: false` — raw HTML export omits query filter headers)

## 3. Paddy Disease Dataset & Production Model

- **Dataset:** `Data/datasets/paddy-doctor/` (`13,880` JPG images, `1,046.0 MB`, Git-ignored)
- **Production Model:** `efficientnet_b0-paddy-v1` (ONNX Runtime CPU, live on `https://agriflux-ml.onrender.com`)
- **Held-out Test (`n=1,550`):** `accuracy=0.9484`, `macro_f1=0.9437`, calibrated `ECE=0.0088` (`T=1.1625`), selective accuracy `97.53%` at `94.13%` coverage (`threshold=0.70`).
- **Status:** **LIVE & UNCHANGED** (not retrained).
