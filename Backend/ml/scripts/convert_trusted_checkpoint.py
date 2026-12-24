"""
One-Time Trusted Offline Checkpoint Converter (.pt -> .safetensors)
-------------------------------------------------------------------
Strictly locked to the single verified historical checkpoint:
  Backend/ml/artifacts/disease_model.pt
  SHA-256: F34D6986FE571913A114C106CE2B370B430F9EDA0D00A47A04CBBE740366F788

Does NOT accept arbitrary CLI input paths. Aborts immediately if SHA-256 differs.
Verifies numerical parity (max |delta prob| < 1e-6) before reporting success.
Never modifies or deletes the original .pt file.
"""
from __future__ import annotations

import hashlib
import os
import sys
from pathlib import Path
from typing import Any

import torch

ML_ROOT = Path(__file__).resolve().parent.parent
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from disease.train import build_model  # noqa: E402
from service.model_loader import (  # noqa: E402
    SERIALIZATION_FORMAT,
    load_safetensors_checkpoint,
    save_safetensors_checkpoint,
)

TRUSTED_SOURCE_PATH = ML_ROOT / "artifacts" / "disease_model.pt"
TRUSTED_SOURCE_SHA256 = "F34D6986FE571913A114C106CE2B370B430F9EDA0D00A47A04CBBE740366F788"
OUTPUT_SAFETENSORS_PATH = ML_ROOT / "artifacts" / "disease_model.safetensors"

DEFAULT_TEMPERATURE = float(os.getenv("DISEASE_TEMPERATURE", "1.1625"))
DEFAULT_CONFIDENCE_THRESHOLD = float(os.getenv("DISEASE_INCONCLUSIVE_THRESHOLD", "0.70"))
MAX_PROB_DIFF_TOLERANCE = 1e-6


def compute_sha256_streaming(path: Path, chunk_size: int = 1024 * 1024) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(chunk_size)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest().upper()


def verify_source_hash(path: Path, expected_sha256: str) -> str:
    if not path.is_file():
        raise FileNotFoundError(f"Trusted checkpoint not found: {path}")
    actual = compute_sha256_streaming(path)
    if actual != expected_sha256.upper():
        raise RuntimeError(
            f"SHA-256 verification failed! Expected {expected_sha256.upper()}, got {actual}. "
            "Aborting BEFORE deserialization."
        )
    return actual


def _extract_metadata(ckpt: dict[str, Any], source_sha256: str) -> dict[str, Any]:
    meta: dict[str, Any] = {
        "arch": ckpt["arch"],
        "classes": ckpt["classes"],
        "class_to_idx": ckpt["class_to_idx"],
        "image_size": int(ckpt["image_size"]),
        "model_version": ckpt["model_version"],
        "temperature": DEFAULT_TEMPERATURE,
        "confidence_threshold": DEFAULT_CONFIDENCE_THRESHOLD,
        "source_checkpoint_sha256": source_sha256,
        "serialization_format": SERIALIZATION_FORMAT,
    }
    for optional_key in (
        "trained_at",
        "best_val_acc",
        "best_val_macro_f1",
        "seed",
        "batch_size",
        "epochs",
        "lr",
        "device_trained",
        "dataset",
        "train_samples",
        "val_samples",
    ):
        if optional_key in ckpt:
            meta[optional_key] = ckpt[optional_key]
    return meta


def convert_and_verify() -> dict[str, Any]:
    if len(sys.argv) > 1:
        raise RuntimeError("This one-time converter does not accept CLI path arguments.")

    # 1. Verify exact trusted SHA-256 BEFORE any deserialization.
    actual_sha = verify_source_hash(TRUSTED_SOURCE_PATH, TRUSTED_SOURCE_SHA256)

    # 2. Deserialize verified historical checkpoint on CPU only.
    ckpt = torch.load(TRUSTED_SOURCE_PATH, map_location="cpu", weights_only=False)
    state_dict: dict[str, torch.Tensor] = ckpt["state_dict"]
    metadata = _extract_metadata(ckpt, actual_sha)

    # 3. Write Safetensors artifact and JSON sidecar atomically.
    weights_path, meta_path = save_safetensors_checkpoint(
        OUTPUT_SAFETENSORS_PATH, state_dict, metadata
    )

    # 4. Reload via central safe loader and verify exact numerical parity.
    orig_model = build_model(metadata["arch"], num_classes=len(metadata["classes"]), pretrained=False)
    orig_model.load_state_dict(state_dict, strict=True)
    orig_model.eval()

    safe_model, safe_classes, safe_meta, _ = load_safetensors_checkpoint(weights_path, device="cpu")
    assert safe_classes == metadata["classes"], "Class ordering mismatch!"
    assert safe_meta["arch"] == metadata["arch"], "Architecture mismatch!"

    # Tensor-level exact check
    orig_sd = orig_model.state_dict()
    safe_sd = safe_model.state_dict()
    assert set(orig_sd.keys()) == set(safe_sd.keys()), "Tensor key set mismatch!"
    total_params = 0
    for k in orig_sd:
        assert orig_sd[k].shape == safe_sd[k].shape, f"Shape mismatch on {k}"
        assert orig_sd[k].dtype == safe_sd[k].dtype, f"Dtype mismatch on {k}"
        assert torch.equal(orig_sd[k], safe_sd[k]), f"Tensor value mismatch on {k}"
        total_params += orig_sd[k].numel()

    # Forward-pass numerical parity on deterministic fixtures
    gen = torch.Generator().manual_seed(42)
    x = torch.randn(4, 3, metadata["image_size"], metadata["image_size"], generator=gen)
    temp = DEFAULT_TEMPERATURE
    thresh = DEFAULT_CONFIDENCE_THRESHOLD

    with torch.no_grad():
        logits_orig = orig_model(x)
        logits_safe = safe_model(x)
        max_logit_diff = float((logits_orig - logits_safe).abs().max().item())

        probs_orig = torch.softmax(logits_orig, dim=1)
        probs_safe = torch.softmax(logits_safe, dim=1)
        max_prob_diff = float((probs_orig - probs_safe).abs().max().item())

        cal_orig = torch.softmax(logits_orig / temp, dim=1)
        cal_safe = torch.softmax(logits_safe / temp, dim=1)
        max_cal_prob_diff = float((cal_orig - cal_safe).abs().max().item())

        top_orig = cal_orig.argmax(dim=1).tolist()
        top_safe = cal_safe.argmax(dim=1).tolist()
        state_orig = (cal_orig.max(dim=1).values >= thresh).tolist()
        state_safe = (cal_safe.max(dim=1).values >= thresh).tolist()

    assert top_orig == top_safe, "Top predicted classes diverged!"
    assert state_orig == state_safe, "Classification result states diverged!"
    assert max(max_prob_diff, max_cal_prob_diff) < MAX_PROB_DIFF_TOLERANCE, (
        f"Probability parity exceeded tolerance: raw={max_prob_diff}, cal={max_cal_prob_diff}"
    )

    return {
        "source_sha256": actual_sha,
        "source_size_bytes": TRUSTED_SOURCE_PATH.stat().st_size,
        "safetensors_path": str(weights_path),
        "safetensors_sha256": compute_sha256_streaming(weights_path),
        "safetensors_size_bytes": weights_path.stat().st_size,
        "metadata_path": str(meta_path),
        "metadata_sha256": compute_sha256_streaming(meta_path),
        "tensor_count": len(safe_sd),
        "total_parameters": total_params,
        "max_logit_diff": max_logit_diff,
        "max_prob_diff": max_prob_diff,
        "max_cal_prob_diff": max_cal_prob_diff,
        "top_classes_identical": True,
        "result_states_identical": True,
        "parity_passed": True,
    }


if __name__ == "__main__":
    import json

    print(json.dumps(convert_and_verify(), indent=2))
