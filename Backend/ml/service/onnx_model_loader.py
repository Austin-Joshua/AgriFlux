"""
AgriFlux ONNX Runtime CPU Model Loader (Zero PyTorch)
-----------------------------------------------------
Loads and verifies disease_model.onnx + disease_model.onnx.json strictly via
ONNX Runtime CPUExecutionProvider.
Never imports torch, torchvision, or pickle.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
from pathlib import Path
from typing import Any

import onnxruntime as ort

SUPPORTED_ARCHS = {"efficientnet_b0", "mobilenet_v3_small"}
SERIALIZATION_FORMAT = "onnx"
REQUIRED_METADATA_KEYS = {
    "architecture",
    "model_version",
    "serialization_format",
    "input_name",
    "output_name",
    "input_shape",
    "classes",
    "class_to_idx",
    "preprocessing",
    "temperature",
    "confidence_threshold",
}


def sidecar_path_for(onnx_path: Path) -> Path:
    return Path(f"{onnx_path}.json")


def compute_sha256_streaming(path: Path, chunk_size: int = 256 * 1024) -> str:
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


def _validate_metadata(metadata: Any) -> dict[str, Any]:
    if not isinstance(metadata, dict):
        raise ValueError("ONNX metadata sidecar must be a JSON object.")
    missing = REQUIRED_METADATA_KEYS - set(metadata.keys())
    if missing:
        raise ValueError(f"ONNX metadata missing required fields: {sorted(missing)}")
    if metadata["serialization_format"] != SERIALIZATION_FORMAT:
        raise ValueError("Unsupported serialization format. Expected 'onnx'.")
    if metadata["architecture"] not in SUPPORTED_ARCHS:
        raise ValueError(f"Unsupported architecture '{metadata['architecture']}'.")
    classes = metadata["classes"]
    if not isinstance(classes, list) or not classes or not all(isinstance(c, str) for c in classes):
        raise ValueError("ONNX metadata 'classes' must be a non-empty list of strings.")
    if metadata["class_to_idx"] != {c: i for i, c in enumerate(classes)}:
        raise ValueError("ONNX metadata 'class_to_idx' does not match 'classes' ordering.")
    if float(metadata["temperature"]) <= 0:
        raise ValueError("ONNX metadata 'temperature' must be positive.")
    thresh = float(metadata["confidence_threshold"])
    if not (0.0 < thresh <= 1.0):
        raise ValueError("ONNX metadata 'confidence_threshold' must be in (0, 1].")
    return metadata


def load_onnx_model(
    onnx_path: Path,
    *,
    expected_model_sha256: str | None = None,
    expected_metadata_sha256: str | None = None,
    require_digests: bool = False,
) -> tuple[ort.InferenceSession, list[str], dict[str, Any]]:
    if onnx_path.suffix != ".onnx":
        raise ValueError("Refusing to load non-ONNX artifact. Only .onnx artifacts are permitted.")
    if not onnx_path.is_file():
        raise FileNotFoundError("ONNX model artifact not found.")
    meta_path = sidecar_path_for(onnx_path)
    if not meta_path.is_file():
        raise FileNotFoundError("ONNX metadata sidecar not found.")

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
        _verify_file_digest(onnx_path, model_digest, "EXPECTED_MODEL_SHA256")
    if meta_digest:
        _verify_file_digest(meta_path, meta_digest, "EXPECTED_MODEL_METADATA_SHA256")

    try:
        raw_meta = json.loads(meta_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ValueError("ONNX metadata sidecar is not valid JSON.") from exc

    metadata = _validate_metadata(raw_meta)

    # Constrained CPU-only ONNX Runtime session configuration
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    opts.add_session_config_entry("session.intra_op.allow_spinning", "0")

    session = ort.InferenceSession(
        str(onnx_path),
        sess_options=opts,
        providers=["CPUExecutionProvider"],
    )
    return session, metadata["classes"], metadata
