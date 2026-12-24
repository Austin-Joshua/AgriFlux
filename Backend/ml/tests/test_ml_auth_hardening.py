"""Security regression tests for FastAPI ML internal API auth & verified loopback bind (Phase 1.4O.4)."""
from __future__ import annotations

import io
import sys
from pathlib import Path

import numpy as np
import pytest
import torch
from fastapi.testclient import TestClient
from PIL import Image

ML_ROOT = Path(__file__).resolve().parent.parent
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from service import app as app_mod  # noqa: E402

loopback_client = TestClient(app_mod.app, client=("127.0.0.1", 50000))
remote_client = TestClient(app_mod.app, client=("203.0.113.42", 50000))


def _valid_jpeg() -> bytes:
    rng = np.random.default_rng(11)
    arr = rng.integers(30, 210, size=(128, 128, 3), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="RGB").save(buf, format="JPEG")
    return buf.getvalue()


def _attach_dummy_model(monkeypatch):
    called = {"count": 0}

    class _SpyModel:
        def __call__(self, _x):
            called["count"] += 1
            return torch.tensor([[3.5, 0.2, 0.1]], dtype=torch.float32)

    monkeypatch.setitem(app_mod._MODEL_STATE, "loaded", True)
    monkeypatch.setitem(app_mod._MODEL_STATE, "device", "cpu")
    monkeypatch.setitem(app_mod._MODEL_STATE, "classes", ["blast", "normal", "hispa"])
    monkeypatch.setitem(app_mod._MODEL_STATE, "model", _SpyModel())
    return called


def test_production_missing_key_startup_fails(monkeypatch):
    monkeypatch.setattr(app_mod, "ML_INTERNAL_API_KEY", "")
    monkeypatch.delenv("ML_INTERNAL_API_KEY", raising=False)
    monkeypatch.setenv("ML_ENV", "production")
    monkeypatch.delenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", raising=False)
    monkeypatch.setattr(app_mod, "_VERIFIED_LOOPBACK_BIND", False)

    with pytest.raises(RuntimeError, match="ML_INTERNAL_API_KEY must be configured"):
        app_mod.validate_startup_auth()


def test_production_with_bypass_flag_still_requires_key(monkeypatch):
    monkeypatch.setattr(app_mod, "ML_INTERNAL_API_KEY", "")
    monkeypatch.delenv("ML_INTERNAL_API_KEY", raising=False)
    monkeypatch.setenv("ML_ENV", "production")
    monkeypatch.setenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", "true")
    monkeypatch.setenv("ML_BIND_HOST", "127.0.0.1")
    monkeypatch.setattr(app_mod, "_VERIFIED_LOOPBACK_BIND", True)

    with pytest.raises(RuntimeError, match="ML_INTERNAL_API_KEY must be configured"):
        app_mod.validate_startup_auth()

    res = loopback_client.post("/predict/disease", files={"file": ("leaf.jpg", _valid_jpeg(), "image/jpeg")})
    assert res.status_code == 401


def test_dev_bypass_with_verified_loopback_bind_and_client_allowed(monkeypatch):
    monkeypatch.setattr(app_mod, "ML_INTERNAL_API_KEY", "")
    monkeypatch.delenv("ML_INTERNAL_API_KEY", raising=False)
    monkeypatch.setenv("ML_ENV", "development")
    monkeypatch.setenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", "true")
    monkeypatch.setenv("ML_BIND_HOST", "127.0.0.1")
    monkeypatch.setattr(app_mod, "_VERIFIED_LOOPBACK_BIND", True)
    called = _attach_dummy_model(monkeypatch)

    res = loopback_client.post("/predict/disease", files={"file": ("leaf.jpg", _valid_jpeg(), "image/jpeg")})
    assert res.status_code == 200
    assert res.json()["predictedClass"] == "blast"
    assert called["count"] == 1


def test_direct_uvicorn_launch_without_verified_bind_fails_closed(monkeypatch):
    """Even with ML_BIND_HOST=127.0.0.1 and bypass=true, direct uvicorn launch fails closed."""
    monkeypatch.setattr(app_mod, "ML_INTERNAL_API_KEY", "")
    monkeypatch.delenv("ML_INTERNAL_API_KEY", raising=False)
    monkeypatch.setenv("ML_ENV", "development")
    monkeypatch.setenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", "true")
    monkeypatch.setenv("ML_BIND_HOST", "127.0.0.1")
    monkeypatch.setattr(app_mod, "_VERIFIED_LOOPBACK_BIND", False)
    called = _attach_dummy_model(monkeypatch)

    res = loopback_client.post("/predict/disease", files={"file": ("leaf.jpg", _valid_jpeg(), "image/jpeg")})
    assert res.status_code == 401
    assert called["count"] == 0


@pytest.mark.parametrize("bad_bind", ["0.0.0.0", "192.168.1.50", ""])
def test_dev_bypass_with_non_loopback_bind_fails_closed(monkeypatch, bad_bind):
    monkeypatch.setattr(app_mod, "ML_INTERNAL_API_KEY", "")
    monkeypatch.delenv("ML_INTERNAL_API_KEY", raising=False)
    monkeypatch.setenv("ML_ENV", "development")
    monkeypatch.setenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", "true")
    monkeypatch.setattr(app_mod, "_VERIFIED_LOOPBACK_BIND", False)
    if bad_bind:
        monkeypatch.setenv("ML_BIND_HOST", bad_bind)
    else:
        monkeypatch.delenv("ML_BIND_HOST", raising=False)

    with pytest.raises(RuntimeError, match="ML_BIND_HOST"):
        app_mod.validate_startup_auth()

    res = loopback_client.post("/predict/disease", files={"file": ("leaf.jpg", _valid_jpeg(), "image/jpeg")})
    assert res.status_code == 401


def test_dev_bypass_rejects_non_loopback_client_even_with_forwarded_headers(monkeypatch):
    monkeypatch.setattr(app_mod, "ML_INTERNAL_API_KEY", "")
    monkeypatch.delenv("ML_INTERNAL_API_KEY", raising=False)
    monkeypatch.setenv("ML_ENV", "development")
    monkeypatch.setenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", "true")
    monkeypatch.setenv("ML_BIND_HOST", "127.0.0.1")
    monkeypatch.setattr(app_mod, "_VERIFIED_LOOPBACK_BIND", True)
    called = _attach_dummy_model(monkeypatch)

    res = remote_client.post(
        "/predict/disease",
        files={"file": ("leaf.jpg", _valid_jpeg(), "image/jpeg")},
        headers={
            "X-Forwarded-For": "127.0.0.1",
            "Forwarded": "for=127.0.0.1",
            "X-Real-IP": "127.0.0.1",
        },
    )
    assert res.status_code == 401
    assert called["count"] == 0


def test_dev_without_bypass_requires_key(monkeypatch):
    monkeypatch.setattr(app_mod, "ML_INTERNAL_API_KEY", "")
    monkeypatch.delenv("ML_INTERNAL_API_KEY", raising=False)
    monkeypatch.setenv("ML_ENV", "development")
    monkeypatch.delenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", raising=False)
    monkeypatch.setenv("ML_BIND_HOST", "127.0.0.1")
    monkeypatch.setattr(app_mod, "_VERIFIED_LOOPBACK_BIND", True)

    res = loopback_client.post("/predict/disease", files={"file": ("leaf.jpg", _valid_jpeg(), "image/jpeg")})
    assert res.status_code == 401
    assert "key" not in res.json()["detail"].lower()


def test_correct_key_allows_and_wrong_key_skips_inference(monkeypatch):
    secret = "synthetic-test-key-xyz"
    monkeypatch.setenv("ML_INTERNAL_API_KEY", secret)
    monkeypatch.setenv("ML_ENV", "production")
    monkeypatch.setattr(app_mod, "_VERIFIED_LOOPBACK_BIND", False)
    called = _attach_dummy_model(monkeypatch)

    r_bad = remote_client.post(
        "/predict/disease",
        files={"file": ("leaf.jpg", _valid_jpeg(), "image/jpeg")},
        headers={"x-ml-api-key": "wrong-key"},
    )
    assert r_bad.status_code == 401
    assert secret not in r_bad.text
    assert called["count"] == 0

    r_ok = remote_client.post(
        "/predict/disease",
        files={"file": ("leaf.jpg", _valid_jpeg(), "image/jpeg")},
        headers={"x-ml-api-key": secret},
    )
    assert r_ok.status_code == 200
    assert called["count"] == 1


def test_health_exposes_no_secrets(monkeypatch):
    secret = "super-secret-synthetic-ml-key-9876"
    monkeypatch.setenv("ML_INTERNAL_API_KEY", secret)
    res = loopback_client.get("/health")
    assert res.status_code == 200
    assert secret not in res.text
    assert "ML_INTERNAL_API_KEY" not in res.text
