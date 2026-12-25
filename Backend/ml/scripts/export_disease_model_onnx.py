"""
AgriFlux Isolated ONNX Export & Numerical Parity Verifier
---------------------------------------------------------
Exports the verified disease_model.safetensors (EfficientNet-B0) to ONNX
using torch.onnx.export(..., dynamo=True), validates the ONNX graph, runs
PyTorch-vs-ONNX numerical parity checks, and writes:
  - disease_model.onnx
  - disease_model.onnx.json

NEVER loads the legacy .pt pickle checkpoint.
NEVER overwrites disease_model.safetensors.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch

ML_ROOT = Path(__file__).resolve().parent.parent
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from service.model_loader import (  # noqa: E402
    compute_sha256_streaming,
    load_safetensors_checkpoint,
)

ARTIFACTS_DIR = Path(os.getenv("MODELS_DIR", str(ML_ROOT / "artifacts")))
SOURCE_SAFETENSORS = ARTIFACTS_DIR / "disease_model.safetensors"
OUTPUT_ONNX = Path(os.getenv("OUTPUT_ONNX", str(ARTIFACTS_DIR / "disease_model.onnx")))
OUTPUT_META = Path(f"{OUTPUT_ONNX}.json")

EXPECTED_SOURCE_SHA = os.getenv(
    "EXPECTED_MODEL_SHA256",
    "E2F378C3142BA509F297DBDD8790C355523F33A174AFA613D8E03B603E0ABDB8",
)
EXPECTED_SOURCE_META_SHA = os.getenv(
    "EXPECTED_MODEL_METADATA_SHA256",
    "E7A9021E92EBB3B5075477C514EC788A370A190A865ACE5B8E9353BE42550C9A",
)

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]
RESIZE_SHORT_EDGE = 256
CROP_SIZE = 224
INPUT_NAME = "input"
OUTPUT_NAME = "logits"


def _softmax_np(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - np.max(x, axis=1, keepdims=True))
    return e / np.sum(e, axis=1, keepdims=True)


def export_and_verify() -> dict:
    model, classes, meta, _ = load_safetensors_checkpoint(
        SOURCE_SAFETENSORS,
        device="cpu",
        expected_model_sha256=EXPECTED_SOURCE_SHA,
        expected_metadata_sha256=EXPECTED_SOURCE_META_SHA,
        require_digests=True,
    )
    model.eval()
    image_size = int(meta["image_size"])
    temperature = float(meta.get("temperature", 1.1625))
    threshold = float(meta.get("confidence_threshold", 0.70))

    dummy = torch.randn(1, 3, image_size, image_size, dtype=torch.float32)

    exporter_used = "torch.onnx.export(dynamo=True)"
    # Export to a single self-contained ONNX file (no external .data sidecar)
    tmp_onnx = OUTPUT_ONNX.with_suffix(".onnx.tmp")
    torch.onnx.export(
        model,
        (dummy,),
        str(tmp_onnx),
        input_names=[INPUT_NAME],
        output_names=[OUTPUT_NAME],
        dynamo=True,
    )
    # Re-save with onnx to guarantee weights are embedded in one single file
    onnx_model = onnx.load(str(tmp_onnx), load_external_data=True)
    onnx.checker.check_model(onnx_model)
    onnx.save(onnx_model, str(OUTPUT_ONNX), save_as_external_data=False)
    tmp_onnx.unlink(missing_ok=True)
    tmp_data = Path(f"{tmp_onnx}.data")
    tmp_data.unlink(missing_ok=True)

    # Reload and verify via ONNX Runtime CPU with production thread settings
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    opts.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = ort.InferenceSession(str(OUTPUT_ONNX), sess_options=opts, providers=["CPUExecutionProvider"])

    # Deterministic parity verification across 16 distinct synthetic input tensors
    gen = torch.Generator().manual_seed(2026)
    max_logit_diff = 0.0
    max_prob_diff = 0.0
    max_cal_prob_diff = 0.0
    top1_mismatches = 0
    thresh_mismatches = 0

    with torch.no_grad():
        for _ in range(16):
            inp = torch.randn(1, 3, image_size, image_size, generator=gen, dtype=torch.float32)
            pt_logits = model(inp).numpy()
            ort_logits = session.run([OUTPUT_NAME], {INPUT_NAME: inp.numpy()})[0]

            max_logit_diff = max(max_logit_diff, float(np.max(np.abs(pt_logits - ort_logits))))
            pt_p = _softmax_np(pt_logits)
            ort_p = _softmax_np(ort_logits)
            max_prob_diff = max(max_prob_diff, float(np.max(np.abs(pt_p - ort_p))))

            pt_cp = _softmax_np(pt_logits / temperature)
            ort_cp = _softmax_np(ort_logits / temperature)
            max_cal_prob_diff = max(max_cal_prob_diff, float(np.max(np.abs(pt_cp - ort_cp))))

            if int(np.argmax(pt_cp, axis=1)[0]) != int(np.argmax(ort_cp, axis=1)[0]):
                top1_mismatches += 1
            if (float(np.max(pt_cp)) >= threshold) != (float(np.max(ort_cp)) >= threshold):
                thresh_mismatches += 1

    onnx_sha = compute_sha256_streaming(OUTPUT_ONNX)
    opset_version = onnx_model.opset_import[0].version if onnx_model.opset_import else None

    sidecar = {
        "architecture": meta["arch"],
        "model_version": meta["model_version"],
        "serialization_format": "onnx",
        "source_safetensors_sha256": EXPECTED_SOURCE_SHA,
        "source_metadata_sha256": EXPECTED_SOURCE_META_SHA,
        "onnx_sha256": onnx_sha,
        "input_name": INPUT_NAME,
        "output_name": OUTPUT_NAME,
        "input_shape": [1, 3, image_size, image_size],
        "classes": classes,
        "class_to_idx": meta["class_to_idx"],
        "preprocessing": {
            "color_mode": "RGB",
            "resize_short_edge": RESIZE_SHORT_EDGE,
            "center_crop": CROP_SIZE,
            "mean": IMAGENET_MEAN,
            "std": IMAGENET_STD,
            "interpolation": "bilinear",
        },
        "temperature": temperature,
        "confidence_threshold": threshold,
        "onnx_opset": opset_version,
        "exporter": exporter_used,
        "torch_version": torch.__version__,
        "onnx_version": onnx.__version__,
        "onnxruntime_version": ort.__version__,
    }
    OUTPUT_META.write_text(json.dumps(sidecar, indent=2), encoding="utf-8")
    meta_sha = compute_sha256_streaming(OUTPUT_META)

    return {
        "onnx_path": str(OUTPUT_ONNX),
        "onnx_size_bytes": OUTPUT_ONNX.stat().st_size,
        "onnx_sha256": onnx_sha,
        "metadata_path": str(OUTPUT_META),
        "metadata_sha256": meta_sha,
        "onnx_opset": opset_version,
        "exporter": exporter_used,
        "torch_version": torch.__version__,
        "onnx_version": onnx.__version__,
        "onnxruntime_version": ort.__version__,
        "max_logit_diff": max_logit_diff,
        "max_prob_diff": max_prob_diff,
        "max_cal_prob_diff": max_cal_prob_diff,
        "top1_mismatches": top1_mismatches,
        "threshold_mismatches": thresh_mismatches,
        "cases_tested": 16,
    }


if __name__ == "__main__":
    print(json.dumps(export_and_verify(), indent=2))
