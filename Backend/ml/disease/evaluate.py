"""
AgriFlux Disease Model Evaluation & Reporting
---------------------------------------------
Computes genuine confusion matrix, accuracy, macro precision/recall/F1,
per-class precision/recall/F1, and full text classification report
on the held-out test split.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import torch
from sklearn.metrics import classification_report, confusion_matrix
from torch.utils.data import DataLoader

from .train import SplitDataset, build_model, build_transforms


def evaluate(checkpoint_path: Path, splits_dir: Path, output_path: Path) -> dict:
    if not checkpoint_path.exists():
        raise FileNotFoundError(f"Model checkpoint not found: {checkpoint_path}")
    test_path = splits_dir / "test.json"
    if not test_path.exists():
        raise FileNotFoundError(f"Test split not found: {test_path}")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    ckpt = torch.load(checkpoint_path, map_location=device, weights_only=False)
    classes: list[str] = ckpt["classes"]
    class_to_idx = {c: i for i, c in enumerate(classes)}

    model = build_model(ckpt["arch"], num_classes=len(classes), pretrained=False).to(device)
    model.load_state_dict(ckpt["state_dict"])
    model.eval()

    test_rows = json.loads(test_path.read_text(encoding="utf-8"))
    loader = DataLoader(
        SplitDataset(test_rows, class_to_idx, build_transforms(train=False)),
        batch_size=16,
        shuffle=False,
    )

    y_true: list[int] = []
    y_pred: list[int] = []
    with torch.no_grad():
        for x, y in loader:
            preds = model(x.to(device)).argmax(dim=1).cpu().tolist()
            y_pred.extend(preds)
            y_true.extend(y.tolist())

    report_dict = classification_report(
        y_true, y_pred, target_names=classes, output_dict=True, zero_division=0
    )
    report_text = classification_report(
        y_true, y_pred, target_names=classes, digits=4, zero_division=0
    )
    cm = confusion_matrix(y_true, y_pred).tolist()

    result = {
        "model_version": ckpt.get("model_version", "unknown"),
        "arch": ckpt["arch"],
        "classes": classes,
        "test_samples": len(y_true),
        "accuracy": round(float(report_dict["accuracy"]), 4),
        "macro_precision": round(float(report_dict["macro avg"]["precision"]), 4),
        "macro_recall": round(float(report_dict["macro avg"]["recall"]), 4),
        "macro_f1": round(float(report_dict["macro avg"]["f1-score"]), 4),
        "per_class": {
            c: {
                "precision": round(float(report_dict[c]["precision"]), 4),
                "recall": round(float(report_dict[c]["recall"]), 4),
                "f1": round(float(report_dict[c]["f1-score"]), 4),
                "support": int(report_dict[c]["support"]),
            }
            for c in classes
        },
        "confusion_matrix": cm,
        "classification_report": report_text,
        "checkpoint": str(checkpoint_path),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate trained disease model.")
    parser.add_argument("--checkpoint", type=Path, default=Path("Backend/ml/artifacts/disease_model.pt"))
    parser.add_argument("--splits-dir", type=Path, default=Path("Backend/ml/artifacts/splits"))
    parser.add_argument("--output", type=Path, default=Path("Backend/ml/artifacts/eval_report.json"))
    args = parser.parse_args()
    print(json.dumps(evaluate(args.checkpoint, args.splits_dir, args.output), indent=2))


if __name__ == "__main__":
    main()
