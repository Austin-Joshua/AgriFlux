"""
AgriFlux Dataset Preparation & Validation Pipeline (Paddy Doctor / ImageFolder)
------------------------------------------------------------------------------
Validates images, detects corrupt files and SHA-256 duplicates, normalizes labels,
performs stratified leak-free train/val/test splitting, and writes a class-imbalance report.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

from PIL import Image
from sklearn.model_selection import train_test_split

ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def normalize_label(raw: str) -> str:
    return "_".join(raw.strip().lower().replace("-", " ").split())


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def find_image_root(dataset_dir: Path) -> Path:
    """Supports both <dataset>/train_images/<class>/ and <dataset>/<class>/ layouts."""
    train_images = dataset_dir / "train_images"
    if train_images.is_dir():
        return train_images
    return dataset_dir


def prepare_dataset(
    dataset_dir: Path,
    output_dir: Path,
    val_ratio: float = 0.15,
    test_ratio: float = 0.15,
    min_dim: int = 64,
    seed: int = 42,
) -> dict:
    if not dataset_dir.exists():
        raise FileNotFoundError(
            f"Dataset directory not found: {dataset_dir}. "
            "Place the verified Paddy Doctor dataset at Data/datasets/paddy-doctor/ before preparing."
        )

    image_root = find_image_root(dataset_dir)
    class_dirs = sorted([d for d in image_root.iterdir() if d.is_dir()])
    if len(class_dirs) < 2:
        raise ValueError(
            f"Expected at least 2 class subdirectories in {image_root}, found {len(class_dirs)}."
        )

    valid_records: list[dict] = []
    seen_hashes: set[str] = set()
    corrupt_count = 0
    duplicate_count = 0
    too_small_count = 0
    unsupported_ext_count = 0

    for cdir in class_dirs:
        label = normalize_label(cdir.name)
        for p in sorted(cdir.rglob("*")):
            if not p.is_file():
                continue
            if p.suffix.lower() not in ALLOWED_EXTS:
                unsupported_ext_count += 1
                continue
            try:
                with Image.open(p) as img:
                    img.verify()
                with Image.open(p) as img:
                    w, h = img.size
            except Exception:
                corrupt_count += 1
                continue

            if w < min_dim or h < min_dim:
                too_small_count += 1
                continue

            digest = sha256_file(p)
            if digest in seen_hashes:
                duplicate_count += 1
                continue
            seen_hashes.add(digest)

            valid_records.append(
                {
                    "path": str(p.resolve()),
                    "label": label,
                    "width": w,
                    "height": h,
                    "sha256": digest,
                }
            )

    if len(valid_records) < 10:
        raise ValueError(f"Insufficient valid images ({len(valid_records)}) to create splits.")

    labels = [r["label"] for r in valid_records]
    train_recs, temp_recs = train_test_split(
        valid_records,
        test_size=(val_ratio + test_ratio),
        stratify=labels,
        random_state=seed,
    )
    temp_labels = [r["label"] for r in temp_recs]
    rel_test = test_ratio / (val_ratio + test_ratio)
    val_recs, test_recs = train_test_split(
        temp_recs,
        test_size=rel_test,
        stratify=temp_labels,
        random_state=seed,
    )

    output_dir.mkdir(parents=True, exist_ok=True)
    for split_name, rows in (("train", train_recs), ("val", val_recs), ("test", test_recs)):
        (output_dir / f"{split_name}.json").write_text(json.dumps(rows, indent=2), encoding="utf-8")

    class_counts = Counter(labels)
    max_c = max(class_counts.values())
    min_c = min(class_counts.values())

    report = {
        "dataset_dir": str(dataset_dir.resolve()),
        "image_root": str(image_root.resolve()),
        "seed": seed,
        "total_valid": len(valid_records),
        "splits": {
            "train": len(train_recs),
            "val": len(val_recs),
            "test": len(test_recs),
        },
        "rejected": {
            "corrupt": corrupt_count,
            "duplicates": duplicate_count,
            "too_small": too_small_count,
            "unsupported_ext": unsupported_ext_count,
        },
        "classes": sorted(class_counts.keys()),
        "class_counts": dict(sorted(class_counts.items())),
        "imbalance_ratio": round(max_c / min_c, 2) if min_c > 0 else None,
        "leakage_check": {
            "train_val_overlap": len(
                {r["sha256"] for r in train_recs} & {r["sha256"] for r in val_recs}
            ),
            "train_test_overlap": len(
                {r["sha256"] for r in train_recs} & {r["sha256"] for r in test_recs}
            ),
            "val_test_overlap": len(
                {r["sha256"] for r in val_recs} & {r["sha256"] for r in test_recs}
            ),
        },
    }
    (output_dir / "dataset_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare Paddy Doctor dataset splits.")
    parser.add_argument(
        "--dataset-dir",
        type=Path,
        default=Path("Data/datasets/paddy-doctor"),
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("Backend/ml/artifacts/splits"),
    )
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    report = prepare_dataset(args.dataset_dir, args.output_dir, seed=args.seed)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
