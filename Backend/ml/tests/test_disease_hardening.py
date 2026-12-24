"""Hardening tests for FastAPI crop disease inference service (Phase 4)."""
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

client = TestClient(app_mod.app, client=("127.0.0.1", 50000))


@pytest.fixture(autouse=True)
def _allow_dev_unauth(monkeypatch):
    """Enable explicit loopback-only dev opt-in for image-validation tests (auth tested separately)."""
    monkeypatch.delenv("ML_ENV", raising=False)
    monkeypatch.delenv("ENV", raising=False)
    monkeypatch.delenv("NODE_ENV", raising=False)
    monkeypatch.setenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", "true")
    monkeypatch.setenv("ML_BIND_HOST", "127.0.0.1")
    monkeypatch.setattr(app_mod, "_VERIFIED_LOOPBACK_BIND", True)


def _textured_image_bytes(fmt: str = "JPEG", w: int = 128, h: int = 128) -> bytes:
    rng = np.random.default_rng(7)
    arr = rng.integers(30, 210, size=(h, w, 3), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="RGB").save(buf, format=fmt)
    return buf.getvalue()


def _solid_image_bytes(val: int, w: int = 128, h: int = 128) -> bytes:
    arr = np.full((h, w, 3), val, dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="RGB").save(buf, format="PNG")
    return buf.getvalue()


def test_rejects_oversized_upload(monkeypatch):
    monkeypatch.setattr(app_mod, "MAX_UPLOAD_BYTES", 1024)
    big = _textured_image_bytes("PNG", w=256, h=256)
    assert len(big) > 1024
    res = client.post(
        "/predict/disease",
        files={"file": ("big.png", big, "image/png")},
    )
    assert res.status_code == 413


def test_rejects_mime_spoofing_gif_declared_as_jpeg():
    buf = io.BytesIO()
    Image.new("RGB", (128, 128), color=(40, 120, 40)).save(buf, format="GIF")
    res = client.post(
        "/predict/disease",
        files={"file": ("fake.jpg", buf.getvalue(), "image/jpeg")},
    )
    assert res.status_code == 415


def test_rejects_image_bomb(monkeypatch):
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 10_000)
    monkeypatch.setattr(app_mod, "MAX_IMAGE_PIXELS", 10_000)
    img_bytes = _textured_image_bytes("PNG", w=128, h=128)  # 16,384 > 10,000
    res = client.post(
        "/predict/disease",
        files={"file": ("bomb.png", img_bytes, "image/png")},
    )
    assert res.status_code == 400


def test_rejects_blank_dark_and_overexposed_images():
    # Blank / uniform gray
    r_blank = client.post("/predict/disease", files={"file": ("blank.png", _solid_image_bytes(128), "image/png")})
    assert r_blank.status_code == 400
    assert "blank" in r_blank.json()["detail"].lower()

    # Too dark (with slight noise so it passes std check and hits brightness check)
    rng = np.random.default_rng(1)
    dark = np.clip(rng.integers(0, 20, size=(128, 128, 3), dtype=np.uint8), 0, 255)
    b_dark = io.BytesIO()
    Image.fromarray(dark, mode="RGB").save(b_dark, format="PNG")
    r_dark = client.post("/predict/disease", files={"file": ("dark.png", b_dark.getvalue(), "image/png")})
    assert r_dark.status_code == 400
    assert "dark" in r_dark.json()["detail"].lower()

    # Overexposed (with noise so it hits brightness check)
    bright = np.clip(rng.integers(235, 256, size=(128, 128, 3), dtype=np.uint8), 0, 255)
    b_bright = io.BytesIO()
    Image.fromarray(bright, mode="RGB").save(b_bright, format="PNG")
    r_bright = client.post("/predict/disease", files={"file": ("bright.png", b_bright.getvalue(), "image/png")})
    assert r_bright.status_code == 400
    assert "overexposed" in r_bright.json()["detail"].lower()


def test_internal_api_key_auth_constant_time(monkeypatch):
    monkeypatch.setenv("ML_INTERNAL_API_KEY", "secret-ml-key-12345")
    valid = _textured_image_bytes("JPEG")

    r_missing = client.post("/predict/disease", files={"file": ("leaf.jpg", valid, "image/jpeg")})
    assert r_missing.status_code == 401

    r_wrong = client.post(
        "/predict/disease",
        files={"file": ("leaf.jpg", valid, "image/jpeg")},
        headers={"x-ml-api-key": "wrong-key"},
    )
    assert r_wrong.status_code == 401


def test_calibrated_inference_and_inconclusive_threshold(monkeypatch):
    class _DummyModel:
        def __init__(self, logits: list[float]) -> None:
            self._logits = torch.tensor([logits], dtype=torch.float32)

        def __call__(self, _x):
            return self._logits

    monkeypatch.setenv("DISEASE_TEMPERATURE", "1.1625")
    monkeypatch.setenv("DISEASE_INCONCLUSIVE_THRESHOLD", "0.70")
    monkeypatch.setitem(app_mod._MODEL_STATE, "loaded", True)
    monkeypatch.setitem(app_mod._MODEL_STATE, "device", "cpu")
    monkeypatch.setitem(app_mod._MODEL_STATE, "classes", ["blast", "normal", "hispa"])
    monkeypatch.setitem(app_mod._MODEL_STATE, "meta", {"modelVersion": "test-cal-v1"})

    valid = _textured_image_bytes("JPEG")

    # Confident case -> status='ok', temperature scaling applied (calibrated < raw for sharp peak)
    monkeypatch.setitem(app_mod._MODEL_STATE, "model", _DummyModel([3.5, 0.2, 0.1]))
    res_ok = client.post("/predict/disease", files={"file": ("leaf.jpg", valid, "image/jpeg")})
    assert res_ok.status_code == 200
    body_ok = res_ok.json()
    assert body_ok["status"] == "ok"
    assert body_ok["predictedClass"] == "blast"
    assert body_ok["scoreType"] == "temperature_scaled_softmax"
    assert body_ok["temperature"] == 1.1625
    assert body_ok["confidence"] < body_ok["rawConfidence"]

    # Ambiguous case -> status='inconclusive', predictedClass=None
    monkeypatch.setitem(app_mod._MODEL_STATE, "model", _DummyModel([0.8, 0.5, 0.4]))
    res_inc = client.post("/predict/disease", files={"file": ("leaf.jpg", valid, "image/jpeg")})
    assert res_inc.status_code == 200
    body_inc = res_inc.json()
    assert body_inc["status"] == "inconclusive"
    assert body_inc["predictedClass"] is None
    assert body_inc["confidence"] < 0.70
