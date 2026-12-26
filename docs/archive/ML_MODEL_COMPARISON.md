# ML Model Comparison — AgriFlux Phase 06

## Track A — Paddy Disease Classification (`10` classes, `1,550` Val / `1,550` Test)

| Model | Val Acc | Val Macro F1 | Test Acc | Test Macro F1 | ECE (`T`) | Size | CUDA Latency | Duration | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `mobilenet_v3_small-paddy-v1` | `0.9303` | `0.9178` | — | — | — | `5.96 MB` | `11.39 ms` | `1,876.7 s` | Baseline |
| **`efficientnet_b0-paddy-v1`** | **`0.9542`** | **`0.9537`** | **`0.9484`** | **`0.9437`** | **`0.0088`** (`T=1.1625`) | `15.62 MB` | `28.83 ms` | `7,485.4 s` | **Champion (Safetensors + ONNX)** |
| `paddy-disease-v2` (candidate) | — | — | — | — | — | — | — | ~`49 min` est. | `NOT STARTED` |

## Track B — Tamil Nadu District Rice Yield (`38` districts, `795` rows, chronological split)

*Selection strictly locked on lowest Validation RMSE (`2017–2019`, `n=93`). Test (`2020–2022`, `n=113`) evaluated once after selection.*

| Model | Feature Set | Val MAE | Val RMSE | Val R² | Test MAE | Test RMSE | Test R² | Selected? |
|---|---|---:|---:|---:|---:|---:|---:|---|
| `baseline_global_mean` | baseline | `0.8555` | `1.0904` | `-0.2142` | `0.5505` | `0.7378` | `-0.0524` | Baseline |
| `baseline_district_mean` | baseline | `0.6659` | `0.7653` | `0.4019` | `0.4213` | `0.5884` | `0.3307` | Baseline |
| `baseline_prev_year_persistence` | baseline | `0.6788` | `0.9630` | `0.0530` | `0.4031` | `0.5852` | `0.3379` | Baseline |
| **`random_forest__lag_only`** | **`lag_only`** | **`0.4984`** | **`0.6374`** | **`0.5851`** | **`0.3878`** | **`0.5449`** | **`0.4260`** | **Champion (Val)** |
| `ridge__lag_only` (`α=50`) | `lag_only` | `0.5382` | `0.6603` | `0.5547` | `0.3728` | `0.5632` | `0.3867` | Runner-up |
| `gradient_boosting__lag_only` | `lag_only` | `0.5268` | `0.6904` | `0.5132` | `0.4006` | `0.5608` | `0.3919` | Candidate |
| `ridge__combined` (`α=100`) | `combined` | `0.5749` | `0.6934` | `0.5090` | `0.3504` | `0.5486` | `0.4182` | Candidate |
| `gradient_boosting__combined` | `combined` | `0.6246` | `0.7625` | `0.4062` | `0.4021` | `0.5607` | `0.3921` | Candidate |
| `random_forest__combined` | `combined` | `0.6258` | `0.7670` | `0.3993` | `0.3757` | `0.5421` | `0.4319` | Candidate |
| `ridge__weather_only` (`α=5`) | `weather_only` | `0.7891` | `0.9071` | `0.1598` | `0.5107` | `0.6550` | `0.1705` | Ablation |
| `random_forest__weather_only` | `weather_only` | `0.7559` | `0.9110` | `0.1525` | `0.4118` | `0.5734` | `0.3642` | Ablation |
| `gradient_boosting__weather_only` | `weather_only` | `0.8139` | `0.9417` | `0.0943` | `0.4188` | `0.5808` | `0.3479` | Ablation |

*Note:* Whole-year weather-only models lag behind historical baselines on Validation, while adding lagged yield improves strongly over every baseline. Champion selection remained strictly on Validation (no Test peeking).
