"""Regression tests for trusted SHA-256 verification & /ready endpoint (Phase 1.4P.1)."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ML_ROOT = Path(__file__).resolve().parent.parent
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from disease.train import build_model  # noqa: E402
from service import app as app_mod  # noqa: E402
from service.model_loader import (  # noqa: E402
    compute_sha256_streaming,
    load_safetensors_checkpoint,
    save_safetensors_checkpoint,
)

client = TestClient(app_mod.app, client=("127.0.0.1", 50000))


def _make_fixture(tmp_path: Path):
    model = build_model("mobilenet_v3_small", num_classes=2, pretrained=False)
    w = tmp_path / "fixture.safetensors"
    meta = {
        "arch": "mobilenet_v3_small",
        "classes": ["blast", "normal"],
        "class_to_idx": {"blast": 0, "normal": 1},
        "image_size": 224,
        "model_version": "test-v1",
        "temperature": 1.1625,
        "confidence_threshold": 0.70,
    }
    w_path, m_path = save_safetensors_checkpoint(w, model.state_dict(), meta)
    return w_path, m_path, compute_sha256_streaming(w_path), compute_sha256_streaming(m_path)


def test_loader_verifies_valid_digests(tmp_path: Path):
    w_path, _, w_sha, m_sha = _make_fixture(tmp_path)
    model, classes, _, _ = load_safetensors_checkpoint(
        w_path,
        device="cpu",
        expected_model_sha256=w_sha,
        expected_metadata_sha256=m_sha,
        require_digests=True,
    )
    assert len(classes) == 2
    assert not model.training


def test_loader_rejects_wrong_model_digest(tmp_path: Path):
    w_path, _, _, m_sha = _make_fixture(tmp_path)
    with pytest.raises(ValueError, match="EXPECTED_MODEL_SHA256 integrity verification failed"):
        load_safetensors_checkpoint(
            w_path,
            device="cpu",
            expected_model_sha256="0" * 64,
            expected_metadata_sha256=m_sha,
            require_digests=True,
        )


def test_loader_rejects_wrong_metadata_digest(tmp_path: Path):
    w_path, _, w_sha, _ = _make_fixture(tmp_path)
    with pytest.raises(ValueError, match="EXPECTED_MODEL_METADATA_SHA256 integrity verification failed"):
        load_safetensors_checkpoint(
            w_path,
            device="cpu",
            expected_model_sha256=w_sha,
            expected_metadata_sha256="f" * 64,
            require_digests=True,
        )


def test_loader_rejects_missing_required_digests(tmp_path: Path):
    w_path, _, w_sha, m_sha = _make_fixture(tmp_path)
    with pytest.raises(ValueError, match="EXPECTED_MODEL_SHA256 is required"):
        load_safetensors_checkpoint(
            w_path, device="cpu", expected_model_sha256="", expected_metadata_sha256=m_sha, require_digests=True
        )
    with pytest.raises(ValueError, match="EXPECTED_MODEL_METADATA_SHA256 is required"):
        load_safetensors_checkpoint(
            w_path, device="cpu", expected_model_sha256=w_sha, expected_metadata_sha256="", require_digests=True
        )


def test_production_startup_requires_both_digests(monkeypatch):
    monkeypatch.setenv("ML_ENV", "production")
    monkeypatch.setenv("ML_INTERNAL_API_KEY", "syn-key-123")
    monkeypatch.delenv("EXPECTED_MODEL_SHA256", raising=False)
    monkeypatch.setenv("EXPECTED_MODEL_METADATA_SHA256", "a" * 64)
    with pytest.raises(RuntimeError, match="EXPECTED_MODEL_SHA256 must be configured"):
        app_mod.validate_startup_auth()

    monkeypatch.setenv("EXPECTED_MODEL_SHA256", "b" * 64)
    monkeypatch.delenv("EXPECTED_MODEL_METADATA_SHA256", raising=False)
    with pytest.raises(RuntimeError, match="EXPECTED_MODEL_METADATA_SHA256 must be configured"):
        app_mod.validate_startup_auth()


def test_ready_returns_503_when_missing_or_unverified(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(app_mod, "CHECKPOINT_PATH", tmp_path / "missing.safetensors")
    monkeypatch.setitem(app_mod._MODEL_STATE, "loaded", False)
    monkeypatch.setitem(app_mod._MODEL_STATE, "integrityVerified", False)
    monkeypatch.setenv("ML_ENV", "production")

    r = client.get("/ready")
    assert r.status_code == 503
    assert "not ready" in r.json()["detail"].lower()


def test_ready_returns_200_with_verified_fixture_and_no_secrets(monkeypatch, tmp_path: Path):
    w_path, _, w_sha, m_sha = _make_fixture(tmp_path)
    monkeypatch.setattr(app_mod, "CHECKPOINT_PATH", w_path)
    monkeypatch.setenv("ML_ENV", "production")
    monkeypatch.setenv("ML_INTERNAL_API_KEY", "super-secret-do-not-leak")
    monkeypatch.setenv("EXPECTED_MODEL_SHA256", w_sha)
    monkeypatch.setenv("EXPECTED_MODEL_METADATA_SHA256", m_sha)
    monkeypatch.setitem(app_mod._MODEL_STATE, "loaded", False)
    monkeypatch.setitem(app_mod._MODEL_STATE, "integrityVerified", False)

    r = client.get("/ready")
    assert r.status_code == 200
    body = r.json()
    assert body["ready"] is True
    assert body["modelLoaded"] is True
    assert body["integrityVerified"] is True
    assert "super-secret-do-not-leak" not in r.text
    assert w_sha not in r.text
    assert m_sha not in r.text


def test_model_info_requires_auth_in_production(monkeypatch, tmp_path: Path):
    w_path, _, w_sha, m_sha = _make_fixture(tmp_path)
    monkeypatch.setattr(app_mod, "CHECKPOINT_PATH", w_path)
    monkeypatch.setenv("ML_ENV", "production")
    monkeypatch.setenv("ML_INTERNAL_API_KEY", "syn-prod-info-key")
    monkeypatch.setenv("EXPECTED_MODEL_SHA256", w_sha)
    monkeypatch.setenv("EXPECTED_MODEL_METADATA_SHA256", m_sha)
    monkeypatch.setitem(app_mod._MODEL_STATE, "loaded", False)

    r_unauth = client.get("/model/info")
    assert r_unauth.status_code == 401

    r_auth = client.get("/model/info", headers={"x-ml-api-key": "syn-prod-info-key"})
    assert r_auth.status_code == 200
    assert r_auth.json()["loaded"] is True
