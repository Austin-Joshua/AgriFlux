# Disease Model Training Report — AgriFlux Phase 06

**Champion Status:** `PASS` (existing `efficientnet_b0-paddy-v1` fully revalidated on splits, calibration, and FastAPI smoke).  
**New `paddy-disease-v2` Retrain Status:** `NOT STARTED` (deferred — measured **~49 minutes** on NVIDIA T550 Laptop GPU; reproducible command ready below).

## Existing Champion (`efficientnet_b0-paddy-v1`)

- **Artifact:** `Backend/ml/artifacts/disease_model.safetensors` (`16,284,800` B; legacy `.pt` and CPU `.onnx` preserved untouched)
- **Hardware:** `NVIDIA T550 Laptop GPU` (`4.29 GB` VRAM, CUDA `12.6`)
- **Config (`training_summary.json`):** `efficientnet_b0`, `seed=42`, `batch_size=8`, `epochs=8`, `lr=3e-4`, `AdamW(weight_decay=1e-4)`, `CosineAnnealingLR`, inverse-frequency class-weighted `CrossEntropyLoss`
- **Previous Training Duration:** `7,485.36 s` (`~124.8 min`), peak GPU VRAM `757.35 MB`, single-image CUDA latency `28.83 ms`, model size `15.62 MB`
- **Best Validation Epoch:** Epoch `7` (`val_acc=0.9542`, `val_macro_f1=0.9537`)

### Epoch History (`efficientnet_b0-paddy-v1`)

| Epoch | LR | Train Loss | Val Acc | Val Macro F1 |
|---:|---:|---:|---:|---:|
| 1 | `0.000300` | `1.2515` | `0.8006` | `0.7794` |
| 2 | `0.000289` | `0.6715` | `0.8297` | `0.8140` |
| 3 | `0.000256` | `0.4250` | `0.8806` | `0.8730` |
| 4 | `0.000207` | `0.2995` | `0.9174` | `0.9063` |
| 5 | `0.000150` | `0.2187` | `0.9219` | `0.9223` |
| 6 | `0.000093` | `0.1598` | `0.9342` | `0.9311` |
| **7** | `0.000044` | `0.1182` | **`0.9542`** | **`0.9537`** |
| 8 | `0.000011` | `0.0963` | `0.9516` | `0.9479` |

### Held-Out Test Evaluation (`1,550` images, `eval_report.json`)

- **Accuracy:** `0.9484` | **Macro Precision:** `0.9365` | **Macro Recall:** `0.9523` | **Macro F1:** `0.9437`
- **Weakest classes (precision / F1):**
  - `bacterial_leaf_blight`: P=`0.8590`, R=`0.9437`, F1=`0.8993` (`n=71`)
  - `downy_mildew`: P=`0.8544`, R=`0.9565`, F1=`0.9026` (`n=92`, 10 `blast` samples misclassified as `downy_mildew`)
- **Strongest classes:** `bacterial_leaf_streak` (`F1=0.9739`), `dead_heart` (`F1=0.9687`), `normal` (`F1=0.9637`).

### Fresh Phase 06 Calibration & Selective Accuracy (`1,550` Test Images, CUDA)

| Mode | Accuracy | ECE (10-bin) | Multi-class Brier | NLL |
|---|---:|---:|---:|---:|
| Uncalibrated (`T=1.0000`) | `0.9484` | `0.0112` | `0.0747` | `0.1619` |
| Temperature-scaled (`T=1.1625`, fit on Val) | `0.9484` | **`0.0088`** | **`0.0745`** | **`0.1595`** |

- At `inconclusiveThreshold=0.70`: **`1,459 / 1,550` accepted (`94.13%` coverage)**, `91` flagged inconclusive, **`97.53%` selective accuracy**.
- Saved report: `Backend/ml/artifacts/champion_calibration_and_smoke.json`.

## Fresh GPU Throughput Benchmark for Candidate `paddy-disease-v2`

Measured on `320` real training images from `train.json` (`NVIDIA T550 Laptop GPU`):

| Config | 320-img Time | Est. 1 Epoch (`7,233`) | Est. 8 Epochs | Peak VRAM |
|---|---:|---:|---:|---:|
| `bs=8, amp=False` (fp32) | `16.30 s` | `368.4 s` (`6.1 min`) | **`49.1 min`** | `794 MB` |
| `bs=8, amp=True` (fp16) | `22.56 s` | `510.0 s` (`8.5 min`) | `68.0 min` | `794 MB` |
| `bs=16, amp=True` (fp16) | `18.01 s` | `407.1 s` (`6.8 min`) | `54.3 min` | `804 MB` |

`fp32` at `bs=8` is fastest on this laptop because CPU JPEG decoding / transform overhead dominates AMP casting.

## Deferred Candidate Command (`paddy-disease-v2`)

To run a fresh isolated 8-epoch candidate without touching any champion artifact:
```powershell
& "Backend/ml/.venv/Scripts/python.exe" Backend/ml/disease/train.py `
  --splits-dir Backend/ml/artifacts/splits `
  --artifacts-dir Backend/ml/artifacts/candidates/paddy-disease-v2 `
  --arch efficientnet_b0 --epochs 8 --batch-size 8 --lr 3e-4 --seed 42
```
