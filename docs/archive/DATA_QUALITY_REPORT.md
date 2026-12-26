# Data Quality Report — AgriFlux Phase 06

**Overall Classification:** `PASS WITH WARNINGS`

## Track A — Paddy Doctor Image Dataset (`PASS`)

Revalidated live across all `10,333` images referenced in `Backend/ml/artifacts/splits/{train,val,test}.json`:

| Check | Result |
|---|---|
| Train / Val / Test split sizes | `7,233 / 1,550 / 1,550` (`10,333` total) |
| Missing files | `0` |
| Corrupt images (Pillow `verify()`) | `0` |
| Exact SHA-256 duplicates removed during prep | `74` (from `10,407` raw labeled images) |
| Cross-split SHA-256 overlaps (`train∩val`, `train∩test`, `val∩test`) | `0 / 0 / 0` |
| Unique SHA-256 count per split | `7,233 / 1,550 / 1,550` |
| Consistent 10 classes across all splits | `True` |
| Class imbalance ratio | `5.21x` (`bacterial_panicle_blight` `336` vs `normal` `1,749`; handled with inverse-frequency class weights) |

## Track B — Tamil Nadu Rice APY & ERA5 Weather (`PASS WITH WARNINGS`)

| Check | Result | Notes |
|---|---|---|
| Raw APY districts × years | `38 × 26 = 988` | `0` duplicates |
| Complete observations | `795` (`786` normal + `9` extreme flagged) | Extreme yields retained & flagged (`0.0–9.89 t/ha`, mean `3.6162 t/ha`) |
| Partial / Empty APY cells | `4` partial, `189` empty | Excluded from target rows (`193` unmatched weather district-years) |
| Zero area / Zero production | `0` / `1` | Chennai `2020-21` (`108 ha`, `0 t`, urban minimal) |
| Yield reconciliation `|reported - calc|` | max `0.005 t/ha` | Matches 2-decimal rounding |
| Weather districts valid | `38 / 38` | `9,496` daily rows each (`0` missing daily cells) |
| Joined training-ready rows | `795` | `0` unmatched APY rows, `0` null weather cells |
| Forbidden same-year predictors present | `[]` (none) | `area_ha`, `production_tonnes`, `calculated_yield_t_ha`, `yield_diff_t_ha` excluded |
| Lag feature missingness (`%` of `795`) | `lag1=5.53%`, `lag2=10.69%`, `rolling3y=5.41%`, `prev_change=10.82%`, `hist_mean=5.41%` | Caused legitimately by first years of each district/post-split regime; median-imputed strictly inside `Train` pipeline |
| Weather feature missingness (`%` of `795`) | `0.0%` for all 8 features | Complete |

### Warnings / Known Limitations
1. **Crop/Season provenance:** `apy_query_report.xls` does not embed `Rice` / `Whole Year` text in HTML headers (`user_confirmed`).
2. **District splits:** Historical districts split in 2004, 2009, 2019 (`Kanchipuram`→`Chengalpattu`, `Villupuram`→`Kallakurichi`, `Tirunelveli`→`Tenkasi`, `Vellore`→`Ranipet`/`Tirupathur`), and 2020 (`Nagapattinam`→`Mayiladuthurai`). Never merged; `feature_regime_id` resets lag features across splits.
3. **Whole-year weather aggregation:** June–May annual totals blur intra-year monsoon phases (Kuruvai/Samba/Thaladi) and extreme single-week dry spells.
4. **Urban/extreme anomalies:** Chennai (`n=2` in test, `0.0 t/ha` in `2020-21`) and Ramanathapuram drought years (`0.002–0.44 t/ha`) skew squared error sharply.
5. **Centroid weather approximation:** Nearest ERA5 grid point per district headquarters, not polygon-averaged climate.
