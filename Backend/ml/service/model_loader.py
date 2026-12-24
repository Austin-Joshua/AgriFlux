"""
AgriFlux Central Safe Model Loader (Safetensors Only)
-----------------------------------------------------
Loads and saves crop disease classification checkpoints strictly using
Safetensors tensor serialization plus a JSON metadata sidecar.
NEVER invokes torch.load() / pickle deserialization.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
from pathlib import Path
from typing import Any

import torch
from safetensors.torch import load_file, save_file

from disease.train import build_model

SUPPORTED_ARCHS = {"efficientnet_b0", "mobilenet_v3_small"}
SERIALIZATION_FORMAT = "safetensors"
REQUIRED_METADATA_KEYS = {"arch", "classes", "class_to_idx", "image_size", "model_version"}


def sidecar_path_for(safetensors_path: Path) -> Path:
    return Path(f"{safetensors_path}.json")


def save_safetensors_checkpoint(
    safetensors_path: Path,
    state_dict: dict[str, torch.Tensor],
    metadata: dict[str, Any],
) -> tuple[Path, Path]:
    """Atomically write tensor weights to .safetensors and metadata to .safetensors.json."""
    if safetensors_path.suffix != ".safetensors":
        raise ValueError(f"Expected .safetensors extension, got: {safetensors_path.suffix}")
    safetensors_path.parent.mkdir(parents=True, exist_ok=True)
    meta_path = sidecar_path_for(safetensors_path)

    # Move tensors to CPU and ensure contiguous memory for Safetensors compatibility.
    clean_tensors: dict[str, torch.Tensor] = {}
    for key, value in state_dict.items():
        if not isinstance(value, torch.Tensor):
            raise TypeError(f"Non-tensor value in state_dict for key '{key}': {type(value).__name__}")
        clean_tensors[key] = value.detach().cpu().contiguous()

    # Validate required metadata fields before writing.
    missing = REQUIRED_METADATA_KEYS - set(metadata.keys())
    if missing:
        raise ValueError(f"Missing required checkpoint metadata fields: {sorted(missing)}")

    payload = {**metadata, "serialization_format": SERIALIZATION_FORMAT}

    tmp_weights = safetensors_path.with_suffix(".safetensors.tmp")
    tmp_meta = Path(f"{meta_path}.tmp")
    try:
        save_file(clean_tensors, str(tmp_weights))
        tmp_meta.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        os.replace(tmp_weights, safetensors_path)
        os.replace(tmp_meta, meta_path)
    finally:
        if tmp_weights.exists():
            tmp_weights.unlink(missing_ok=True)
        if tmp_meta.exists():
            tmp_meta.unlink(missing_ok=True)

    return safetensors_path, meta_path


def _validate_metadata(metadata: Any) -> dict[str, Any]:
    if not isinstance(metadata, dict):
        raise ValueError("Checkpoint metadata sidecar must be a JSON object.")

    missing = REQUIRED_METADATA_KEYS - set(metadata.keys())
    if missing:
        raise ValueError(f"Checkpoint metadata missing required fields: {sorted(missing)}")

    fmt = metadata.get("serialization_format", SERIALIZATION_FORMAT)
    if fmt != SERIALIZATION_FORMAT:
        raise ValueError(f"Unsupported serialization format: '{fmt}'. Expected '{SERIALIZATION_FORMAT}'.")

    arch = metadata["arch"]
    if arch not in SUPPORTED_ARCHS:
        raise ValueError(f"Unsupported architecture '{arch}'. Allowed: {sorted(SUPPORTED_ARCHS)}.")

    classes = metadata["classes"]
    if not isinstance(classes, list) or len(classes) == 0 or not all(isinstance(c, str) for c in classes):
        raise ValueError("Checkpoint metadata 'classes' must be a non-empty list of strings.")

    class_to_idx = metadata["class_to_idx"]
    expected_map = {c: i for i, c in enumerate(classes)}
    if class_to_idx != expected_map:
        raise ValueError("Checkpoint metadata 'class_to_idx' does not match 'classes' ordering.")

    image_size = metadata["image_size"]
    if not isinstance(image_size, int) or image_size <= 0:
        raise ValueError("Checkpoint metadata 'image_size' must be a positive integer.")

    if "temperature" in metadata and metadata["temperature"] is not None:
        temp = float(metadata["temperature"])
        if temp <= 0:
            raise ValueError("Checkpoint metadata 'temperature' must be positive.")

    if "confidence_threshold" in metadata and metadata["confidence_threshold"] is not None:
        thresh = float(metadata["confidence_threshold"])
        if not (0.0 < thresh <= 1.0):
            raise ValueError("Checkpoint metadata 'confidence_threshold' must be in (0, 1].")

    return metadata


def compute_sha256_streaming(path: Path, chunk_size: int = 1024 * 1024) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(chunk_size)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest().upper()


def _is_valid_sha256_hex(value: str) -> bool:
    return len(value) == 64 and all(c in "0123456789abcdefABCDEF" for c in value)


def _verify_file_digest(path: Path, expected_sha256: str, label: str) -> None:
    expected = expected_sha256.strip().upper()
    if not _is_valid_sha256_hex(expected):
        raise ValueError(f"Configured {label} digest is missing or malformed.")
    actual = compute_sha256_streaming(path)
    if not hmac.compare_digest(actual, expected):
        raise ValueError(f"{label} integrity verification failed.")


def load_safetensors_checkpoint(
    safetensors_path: Path,
    device: torch.device | str | None = None,
    expected_model_sha256: str | None = None,
    expected_metadata_sha256: str | None = None,
    require_digests: bool = False,
) -> tuple[torch.nn.Module, list[str], dict[str, Any], torch.device]:
    """Load a verified Safetensors checkpoint and JSON metadata sidecar without pickle/torch.load."""
    if safetensors_path.suffix != ".safetensors":
        raise ValueError(
            "Refusing to load non-safetensors checkpoint. Only .safetensors artifacts are permitted."
        )
    if not safetensors_path.is_file():
        raise FileNotFoundError("Model weights artifact (.safetensors) not found.")

    meta_path = sidecar_path_for(safetensors_path)
    if not meta_path.is_file():
        raise FileNotFoundError("Model metadata sidecar (.safetensors.json) not found.")

    model_digest = (
        expected_model_sha256
        if expected_model_sha256 is not None
        else os.getenv("EXPECTED_MODEL_SHA256", "")
    ).strip()
    meta_digest = (
        expected_metadata_sha256
        if expected_metadata_sha256 is not None
        else os.getenv("EXPECTED_MODEL_METADATA_SHA256", "")
    ).strip()

    if require_digests:
        if not model_digest:
            raise ValueError("EXPECTED_MODEL_SHA256 is required in production.")
        if not meta_digest:
            raise ValueError("EXPECTED_MODEL_METADATA_SHA256 is required in production.")

    if model_digest:
        _verify_file_digest(safetensors_path, model_digest, "EXPECTED_MODEL_SHA256")
    if meta_digest:
        _verify_file_digest(meta_path, meta_digest, "EXPECTED_MODEL_METADATA_SHA256")

    try:
        raw_meta = json.loads(meta_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ValueError("Model metadata sidecar is not valid JSON.") from exc

    metadata = _validate_metadata(raw_meta)
    classes: list[str] = metadata["classes"]

    resolved_device = (
        torch.device(device)
        if device is not None
        else torch.device("cuda" if torch.cuda.is_available() else "cpu")
    )

    model = build_model(metadata["arch"], num_classes=len(classes), pretrained=False)
    expected_state = model.state_dict()

    tensors = load_file(str(safetensors_path), device="cpu")

    missing_keys = sorted(set(expected_state.keys()) - set(tensors.keys()))
    unexpected_keys = sorted(set(tensors.keys()) - set(expected_state.keys()))
    if missing_keys or unexpected_keys:
        details = []
        if missing_keys:
            details.append(f"missing={len(missing_keys)} (e.g. {missing_keys[0]})")
        if unexpected_keys:
            details.append(f"unexpected={len(unexpected_keys)} (e.g. {unexpected_keys[0]})")
        raise ValueError(f"Checkpoint tensor key mismatch: {', '.join(details)}.")

    for key, expected_tensor in expected_state.items():
        actual_tensor = tensors[key]
        if actual_tensor.shape != expected_tensor.shape:
            raise ValueError(
                f"Tensor shape mismatch for '{key}': expected {tuple(expected_tensor.shape)}, "
                f"got {tuple(actual_tensor.shape)}."
            )

    model.load_state_dict(tensors, strict=True)
    model = model.to(resolved_device)
    model.eval()
    return model, classes, metadata, resolved_device
