"""
AgriFlux Crop Disease Transfer-Learning Trainer
-----------------------------------------------
Supports MobileNetV3-Small and EfficientNet-B0 with CUDA + CPU fallback,
reproducible seeds, class-weighted loss, CosineAnnealingLR scheduling,
per-epoch validation macro F1 / per-class recall, and real best-checkpoint saving.
Never fabricates metrics when dataset splits are absent.
"""
from __future__ import annotations

import argparse
import json
import random
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from PIL import Image
from torch.utils.data import DataLoader, Dataset
from torchvision import models, transforms

IMAGE_SIZE = 224
IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def build_transforms(train: bool) -> transforms.Compose:
    if train:
        return transforms.Compose(
            [
                transforms.RandomResizedCrop(IMAGE_SIZE, scale=(0.8, 1.0)),
                transforms.RandomHorizontalFlip(),
                transforms.RandomVerticalFlip(),
                transforms.ColorJitter(brightness=0.15, contrast=0.15, saturation=0.1),
                transforms.ToTensor(),
                transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
            ]
        )
    return transforms.Compose(
        [
            transforms.Resize(256),
            transforms.CenterCrop(IMAGE_SIZE),
            transforms.ToTensor(),
            transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
        ]
    )


def build_model(arch: str, num_classes: int, pretrained: bool = True) -> nn.Module:
    if arch == "mobilenet_v3_small":
        weights = models.MobileNet_V3_Small_Weights.DEFAULT if pretrained else None
        model = models.mobilenet_v3_small(weights=weights)
        in_features = model.classifier[3].in_features
        model.classifier[3] = nn.Linear(in_features, num_classes)
        return model
    if arch == "efficientnet_b0":
        weights = models.EfficientNet_B0_Weights.DEFAULT if pretrained else None
        model = models.efficientnet_b0(weights=weights)
        in_features = model.classifier[1].in_features
        model.classifier[1] = nn.Linear(in_features, num_classes)
        return model
    raise ValueError(f"Unsupported architecture: {arch}. Choose mobilenet_v3_small or efficientnet_b0.")


class SplitDataset(Dataset):
    def __init__(self, rows: list[dict], class_to_idx: dict[str, int], transform: transforms.Compose):
        self.rows = rows
        self.class_to_idx = class_to_idx
        self.transform = transform

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, idx: int):
        row = self.rows[idx]
        with Image.open(row["path"]) as img:
            x = self.transform(img.convert("RGB"))
        y = self.class_to_idx[row["label"]]
        return x, y


def measure_inference_latency_ms(model: nn.Module, device: torch.device, runs: int = 30) -> float:
    model.eval()
    dummy = torch.randn(1, 3, IMAGE_SIZE, IMAGE_SIZE, device=device)
    with torch.no_grad():
        for _ in range(5):
            _ = model(dummy)
        if device.type == "cuda":
            torch.cuda.synchronize()
        t0 = time.perf_counter()
        for _ in range(runs):
            _ = model(dummy)
        if device.type == "cuda":
            torch.cuda.synchronize()
        elapsed = time.perf_counter() - t0
    return round((elapsed / runs) * 1000.0, 2)


def train(
    splits_dir: Path,
    artifacts_dir: Path,
    arch: str = "mobilenet_v3_small",
    epochs: int = 8,
    batch_size: int = 8,
    lr: float = 3e-4,
    seed: int = 42,
) -> dict:
    train_path = splits_dir / "train.json"
    val_path = splits_dir / "val.json"
    if not train_path.exists() or not val_path.exists():
        raise FileNotFoundError(
            f"Prepared dataset splits missing in {splits_dir}. Run prepare_dataset.py first."
        )

    from sklearn.metrics import classification_report, f1_score

    set_seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    if device.type == "cuda":
        torch.cuda.empty_cache()
        torch.cuda.reset_peak_memory_stats(device)

    train_rows = json.loads(train_path.read_text(encoding="utf-8"))
    val_rows = json.loads(val_path.read_text(encoding="utf-8"))
    classes = sorted({r["label"] for r in train_rows})
    class_to_idx = {c: i for i, c in enumerate(classes)}

    train_ds = SplitDataset(train_rows, class_to_idx, build_transforms(train=True))
    val_ds = SplitDataset(val_rows, class_to_idx, build_transforms(train=False))

    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True, num_workers=0, pin_memory=(device.type == "cuda"))
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, num_workers=0, pin_memory=(device.type == "cuda"))

    # Inverse-frequency class weighting for imbalance handling
    counts = np.zeros(len(classes), dtype=np.float32)
    for r in train_rows:
        counts[class_to_idx[r["label"]]] += 1.0
    class_weights = torch.tensor(counts.sum() / (len(classes) * np.maximum(counts, 1.0)), device=device)

    model = build_model(arch, num_classes=len(classes), pretrained=True).to(device)
    criterion = nn.CrossEntropyLoss(weight=class_weights)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs)

    best_val_macro_f1 = -1.0
    best_val_acc = -1.0
    best_val_recall_per_class: dict[str, float] = {}
    history: list[dict] = []
    artifacts_dir.mkdir(parents=True, exist_ok=True)
    ckpt_path = artifacts_dir / "disease_model.safetensors"

    t_start = time.perf_counter()

    for epoch in range(1, epochs + 1):
        model.train()
        running_loss = 0.0
        for x, y in train_loader:
            x, y = x.to(device, non_blocking=True), y.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)
            out = model(x)
            loss = criterion(out, y)
            loss.backward()
            optimizer.step()
            running_loss += float(loss.item()) * x.size(0)

        current_lr = float(optimizer.param_groups[0]["lr"])
        scheduler.step()
        train_loss = running_loss / max(len(train_ds), 1)

        model.eval()
        y_true: list[int] = []
        y_pred: list[int] = []
        with torch.no_grad():
            for x, y in val_loader:
                x = x.to(device, non_blocking=True)
                preds = model(x).argmax(dim=1).cpu().tolist()
                y_pred.extend(preds)
                y_true.extend(y.tolist())

        correct = sum(1 for yt, yp in zip(y_true, y_pred) if yt == yp)
        val_acc = correct / max(len(y_true), 1)
        val_macro_f1 = float(f1_score(y_true, y_pred, average="macro", zero_division=0))

        history.append(
            {
                "epoch": epoch,
                "lr": round(current_lr, 6),
                "train_loss": round(train_loss, 4),
                "val_acc": round(val_acc, 4),
                "val_macro_f1": round(val_macro_f1, 4),
            }
        )
        print(
            f"[{arch}] Epoch {epoch}/{epochs} | lr={current_lr:.6f} | "
            f"train_loss={train_loss:.4f} | val_acc={val_acc:.4f} | val_macro_f1={val_macro_f1:.4f}",
            flush=True,
        )

        if val_macro_f1 > best_val_macro_f1 or (
            abs(val_macro_f1 - best_val_macro_f1) < 1e-6 and val_acc > best_val_acc
        ):
            best_val_macro_f1 = val_macro_f1
            best_val_acc = val_acc
            cls_rep = classification_report(
                y_true, y_pred, target_names=classes, output_dict=True, zero_division=0
            )
            best_val_recall_per_class = {
                c: round(float(cls_rep[c]["recall"]), 4) for c in classes
            }
            from service.model_loader import save_safetensors_checkpoint

            save_safetensors_checkpoint(
                ckpt_path,
                model.state_dict(),
                {
                    "arch": arch,
                    "classes": classes,
                    "class_to_idx": class_to_idx,
                    "image_size": IMAGE_SIZE,
                    "model_version": f"{arch}-paddy-v1",
                    "trained_at": datetime.now(timezone.utc).isoformat(),
                    "best_val_acc": round(best_val_acc, 4),
                    "best_val_macro_f1": round(best_val_macro_f1, 4),
                    "seed": seed,
                    "batch_size": batch_size,
                    "epochs": epochs,
                    "lr": lr,
                    "device_trained": str(device),
                    "dataset": "paddy-doctor",
                    "train_samples": len(train_rows),
                    "val_samples": len(val_rows),
                },
            )

    training_duration_sec = round(time.perf_counter() - t_start, 2)
    peak_gpu_memory_mb = (
        round(torch.cuda.max_memory_allocated(device) / (1024**2), 2)
        if device.type == "cuda"
        else 0.0
    )
    model_size_mb = round(ckpt_path.stat().st_size / (1024**2), 2) if ckpt_path.exists() else 0.0

    # Reload best checkpoint via Safetensors loader to measure single-image inference latency
    from service.model_loader import load_safetensors_checkpoint

    model, _, _, device = load_safetensors_checkpoint(ckpt_path, device=device)
    latency_ms = measure_inference_latency_ms(model, device)

    summary = {
        "arch": arch,
        "model_version": f"{arch}-paddy-v1",
        "device": str(device),
        "gpu_name": torch.cuda.get_device_name(0) if device.type == "cuda" else "cpu",
        "seed": seed,
        "batch_size": batch_size,
        "epochs": epochs,
        "lr": lr,
        "classes": classes,
        "train_samples": len(train_rows),
        "val_samples": len(val_rows),
        "best_val_acc": round(best_val_acc, 4),
        "best_val_macro_f1": round(best_val_macro_f1, 4),
        "best_val_per_class_recall": best_val_recall_per_class,
        "training_duration_sec": training_duration_sec,
        "peak_gpu_memory_mb": peak_gpu_memory_mb,
        "model_size_mb": model_size_mb,
        "avg_inference_latency_ms": latency_ms,
        "checkpoint": str(ckpt_path),
        "history": history,
    }
    (artifacts_dir / "training_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")

    # Release GPU memory explicitly
    del model, optimizer, scheduler, criterion
    if device.type == "cuda":
        torch.cuda.empty_cache()

    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Train AgriFlux crop disease classifier.")
    parser.add_argument("--splits-dir", type=Path, default=Path("Backend/ml/artifacts/splits"))
    parser.add_argument("--artifacts-dir", type=Path, default=Path("Backend/ml/artifacts"))
    parser.add_argument(
        "--arch",
        choices=["mobilenet_v3_small", "efficientnet_b0"],
        default="mobilenet_v3_small",
    )
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    summary = train(
        args.splits_dir,
        args.artifacts_dir,
        arch=args.arch,
        epochs=args.epochs,
        batch_size=args.batch_size,
        lr=args.lr,
        seed=args.seed,
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
