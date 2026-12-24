"""Security tests for Safetensors checkpoint migration (Phase 1.4O)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest
import torch
from safetensors.torch import save_file

ML_ROOT = Path(__file__).resolve().parent.parent
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from disease.train import build_model  # noqa: E402
from scripts import convert_trusted_checkpoint as conv  # noqa: E402
from service.model_loader import (  # noqa: E402
    load_safetensors_checkpoint,
    save_safetensors_checkpoint,
    sidecar_path_for,
)


def _sample_metadata(classes: list[str] | None = None, arch: str = "mobilenet_v3_small") -> dict:
    cls = classes or ["blast", "normal"]
    return {
        "arch": arch,
        "classes": cls,
        "class_to_idx": {c: i for i, c in enumerate(cls)},
        "image_size": 224,
        "model_version": f"{arch}-test-v1",
        "temperature": 1.1625,
        "confidence_threshold": 0.70,
    }


def _make_fixture(tmp_path: Path, arch: str = "mobilenet_v3_small", classes: list[str] | None = None):
    cls = classes or ["blast", "normal"]
    model = build_model(arch, num_classes=len(cls), pretrained=False)
    weights_path = tmp_path / "fixture.safetensors"
    meta = _sample_metadata(cls, arch=arch)
    save_safetensors_checkpoint(weights_path, model.state_dict(), meta)
    return weights_path, model, meta


def test_converter_aborts_on_sha256_mismatch(tmp_path: Path):
    fake_ckpt = tmp_path / "tampered.pt"
    fake_ckpt.write_bytes(b"not-the-trusted-checkpoint")
    with pytest.raises(RuntimeError, match="SHA-256 verification failed"):
        conv.verify_source_hash(fake_ckpt, "0" * 64)


def test_converter_refuses_cli_arguments(monkeypatch):
    monkeypatch.setattr(sys, "argv", ["convert_trusted_checkpoint.py", "arbitrary.pt"])
    with pytest.raises(RuntimeError, match="does not accept CLI path arguments"):
        conv.convert_and_verify()


def test_loader_rejects_non_safetensors_path(tmp_path: Path):
    pt_path = tmp_path / "model.pt"
    pt_path.write_bytes(b"dummy")
    with pytest.raises(ValueError, match="Only .safetensors artifacts are permitted"):
        load_safetensors_checkpoint(pt_path, device="cpu")


def test_loader_rejects_missing_artifact(tmp_path: Path):
    with pytest.raises(FileNotFoundError, match="not found"):
        load_safetensors_checkpoint(tmp_path / "missing.safetensors", device="cpu")


def test_loader_rejects_missing_sidecar(tmp_path: Path):
    w, _, _ = _make_fixture(tmp_path)
    sidecar_path_for(w).unlink()
    with pytest.raises(FileNotFoundError, match="sidecar"):
        load_safetensors_checkpoint(w, device="cpu")


def test_loader_rejects_invalid_architecture(tmp_path: Path):
    w, _, meta = _make_fixture(tmp_path)
    meta["arch"] = "unknown_arch"
    sidecar_path_for(w).write_text(json.dumps(meta), encoding="utf-8")
    with pytest.raises(ValueError, match="Unsupported architecture"):
        load_safetensors_checkpoint(w, device="cpu")


def test_loader_rejects_missing_tensor_key(tmp_path: Path):
    w, model, meta = _make_fixture(tmp_path)
    sd = {k: v.cpu().contiguous() for k, v in model.state_dict().items()}
    first_key = next(iter(sd.keys()))
    del sd[first_key]
    save_file(sd, str(w))
    with pytest.raises(ValueError, match="missing="):
        load_safetensors_checkpoint(w, device="cpu")


def test_loader_rejects_unexpected_tensor_key(tmp_path: Path):
    w, model, _ = _make_fixture(tmp_path)
    sd = {k: v.cpu().contiguous() for k, v in model.state_dict().items()}
    sd["rogue.extra.weight"] = torch.zeros(1)
    save_file(sd, str(w))
    with pytest.raises(ValueError, match="unexpected="):
        load_safetensors_checkpoint(w, device="cpu")


def test_loader_rejects_shape_mismatch(tmp_path: Path):
    w, model, _ = _make_fixture(tmp_path)
    sd = {k: v.cpu().contiguous() for k, v in model.state_dict().items()}
    key = "classifier.3.weight"
    sd[key] = torch.zeros((sd[key].shape[0] + 1, sd[key].shape[1]))
    save_file(sd, str(w))
    with pytest.raises(ValueError, match="Tensor shape mismatch"):
        load_safetensors_checkpoint(w, device="cpu")


def test_loader_roundtrip_cpu_never_calls_torch_load(tmp_path: Path, monkeypatch):
    w, orig_model, meta = _make_fixture(tmp_path)
    orig_model.eval()

    def _forbid_torch_load(*args, **kwargs):
        raise AssertionError("torch.load() must NEVER be called by safe loader!")

    monkeypatch.setattr(torch, "load", _forbid_torch_load)

    loaded_model, classes, loaded_meta, device = load_safetensors_checkpoint(w, device="cpu")
    assert device.type == "cpu"
    assert classes == meta["classes"]
    assert loaded_meta["serialization_format"] == "safetensors"

    x = torch.randn(1, 3, 224, 224)
    with torch.no_grad():
        assert torch.allclose(orig_model(x), loaded_model(x), atol=1e-6)


def test_loader_cuda_when_available(tmp_path: Path):
    if not torch.cuda.is_available():
        pytest.skip("CUDA hardware unavailable")
    w, _, _ = _make_fixture(tmp_path)
    loaded_model, _, _, device = load_safetensors_checkpoint(w, device="cuda")
    assert device.type == "cuda"
    assert next(loaded_model.parameters()).is_cuda


def test_production_safetensors_artifact_loads_safely(monkeypatch):
    artifact = ML_ROOT / "artifacts" / "disease_model.safetensors"
    if not artifact.is_file():
        pytest.skip("Converted artifact not present")

    def _forbid_torch_load(*args, **kwargs):
        raise AssertionError("torch.load() must NEVER be called for inference!")

    monkeypatch.setattr(torch, "load", _forbid_torch_load)

    model, classes, meta, _ = load_safetensors_checkpoint(artifact)
    assert meta["arch"] == "efficientnet_b0"
    assert meta["model_version"] == "efficientnet_b0-paddy-v1"
    assert len(classes) == 10
    assert meta["temperature"] == 1.1625
    assert meta["confidence_threshold"] == 0.70
    assert meta["source_checkpoint_sha256"] == conv.TRUSTED_SOURCE_SHA256
    assert not model.training
