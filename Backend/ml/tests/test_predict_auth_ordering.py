"""Security tests proving X-ML-API-Key auth runs BEFORE multipart body validation (Phase 06.3)."""
from __future__ import annotations

import io
import sys
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

ML_ROOT = Path(__file__).resolve().parent.parent
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from service import app as torch_app_mod  # noqa: E402
from service import onnx_app as onnx_app_mod  # noqa: E402

TEST_KEY = "phase063-synthetic-test-key"
WRONG_KEY = "phase063-wrong-test-key"
CLASSES = [
    "bacterial_leaf_blight",
    "bacterial_leaf_streak",
    "bacterial_panicle_blight",
    "blast",
    "brown_spot",
    "dead_heart",
    "downy_mildew",
    "hispa",
    "normal",
    "tungro",
]


def _make_valid_jpeg_bytes() -> bytes:
    # Textured RGB image that passes brightness/contrast quality gates
    arr = np.zeros((128, 128, 3), dtype=np.uint8)
    arr[:, :64, 1] = 140
    arr[:, 64:, 1] = 75
    arr[::2, :, 0] = 60
    buf = io.BytesIO()
    Image.fromarray(arr, mode="RGB").save(buf, format="JPEG")
    return buf.getvalue()


class _SpyOnnxSession:
    def __init__(self):
        self.calls = 0

    def run(self, _outputs, _inputs):  # noqa: ANN001
        self.calls += 1
        logits = np.zeros((1, 10), dtype=np.float32)
        logits[0, 8] = 6.0  # normal
        return [logits]


@pytest.fixture
def onnx_client(monkeypatch):
    monkeypatch.setenv("ML_ENV", "production")
    monkeypatch.setenv("ML_INTERNAL_API_KEY", TEST_KEY)
    monkeypatch.setenv("EXPECTED_MODEL_SHA256", "A" * 64)
    monkeypatch.setenv("EXPECTED_MODEL_METADATA_SHA256", "B" * 64)
    spy = _SpyOnnxSession()
    monkeypatch.setitem(onnx_app_mod._MODEL_STATE, "loaded", True)
    monkeypatch.setitem(onnx_app_mod._MODEL_STATE, "integrityVerified", True)
    monkeypatch.setitem(onnx_app_mod._MODEL_STATE, "session", spy)
    monkeypatch.setitem(onnx_app_mod._MODEL_STATE, "classes", CLASSES)
    monkeypatch.setitem(onnx_app_mod._MODEL_STATE, "input_name", "input")
    monkeypatch.setitem(onnx_app_mod._MODEL_STATE, "output_name", "logits")
    monkeypatch.setitem(
        onnx_app_mod._MODEL_STATE,
        "meta",
        {"arch": "efficientnet_b0", "modelVersion": "efficientnet_b0-paddy-v1"},
    )
    return TestClient(onnx_app_mod.app), spy


@pytest.fixture
def torch_client(monkeypatch):
    monkeypatch.setenv("ML_ENV", "production")
    monkeypatch.setenv("ML_INTERNAL_API_KEY", TEST_KEY)
    monkeypatch.setenv("EXPECTED_MODEL_SHA256", "A" * 64)
    monkeypatch.setenv("EXPECTED_MODEL_METADATA_SHA256", "B" * 64)
    calls = {"n": 0}

    def _fake_model(_tensor):
        import torch

        calls["n"] += 1
        out = torch.zeros((1, 10), dtype=torch.float32)
        out[0, 8] = 6.0
        return out

    monkeypatch.setitem(torch_app_mod._MODEL_STATE, "loaded", True)
    monkeypatch.setitem(torch_app_mod._MODEL_STATE, "integrityVerified", True)
    monkeypatch.setitem(torch_app_mod._MODEL_STATE, "model", _fake_model)
    monkeypatch.setitem(torch_app_mod._MODEL_STATE, "classes", CLASSES)
    monkeypatch.setitem(torch_app_mod._MODEL_STATE, "device", "cpu")
    monkeypatch.setitem(
        torch_app_mod._MODEL_STATE,
        "meta",
        {"arch": "efficientnet_b0", "modelVersion": "efficientnet_b0-paddy-v1"},
    )
    return TestClient(torch_app_mod.app), calls


def test_onnx_missing_key_no_file_returns_401(onnx_client):
    client, spy = onnx_client
    r = client.post("/predict/disease")
    assert r.status_code == 401
    assert spy.calls == 0


def test_onnx_wrong_key_no_file_returns_401(onnx_client):
    client, spy = onnx_client
    r = client.post("/predict/disease", headers={"X-ML-API-Key": WRONG_KEY})
    assert r.status_code == 401
    assert spy.calls == 0


def test_onnx_missing_key_with_valid_image_returns_401(onnx_client):
    client, spy = onnx_client
    r = client.post(
        "/predict/disease",
        files={"file": ("leaf.jpg", _make_valid_jpeg_bytes(), "image/jpeg")},
    )
    assert r.status_code == 401
    assert spy.calls == 0


def test_onnx_wrong_key_with_valid_image_returns_401(onnx_client):
    client, spy = onnx_client
    r = client.post(
        "/predict/disease",
        headers={"X-ML-API-Key": WRONG_KEY},
        files={"file": ("leaf.jpg", _make_valid_jpeg_bytes(), "image/jpeg")},
    )
    assert r.status_code == 401
    assert spy.calls == 0


def test_onnx_correct_key_no_file_returns_422(onnx_client):
    client, spy = onnx_client
    r = client.post("/predict/disease", headers={"X-ML-API-Key": TEST_KEY})
    assert r.status_code == 422
    assert spy.calls == 0


def test_onnx_correct_key_with_valid_image_runs_inference(onnx_client):
    client, spy = onnx_client
    r = client.post(
        "/predict/disease",
        headers={"X-ML-API-Key": TEST_KEY},
        files={"file": ("leaf.jpg", _make_valid_jpeg_bytes(), "image/jpeg")},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["predictedClass"] == "normal"
    assert body["modelVersion"] == "efficientnet_b0-paddy-v1"
    assert spy.calls == 1


def test_onnx_health_ready_and_model_info_auth(onnx_client):
    client, _ = onnx_client
    assert client.get("/health").status_code == 200
    ready = client.get("/ready")
    assert ready.status_code == 200
    assert ready.json()["integrityVerified"] is True
    assert client.get("/model/info").status_code == 401
    assert client.get("/model/info", headers={"X-ML-API-Key": WRONG_KEY}).status_code == 401
    assert client.get("/model/info", headers={"X-ML-API-Key": TEST_KEY}).status_code == 200


def test_onnx_ready_503_when_integrity_unverified_in_production(onnx_client, monkeypatch):
    client, _ = onnx_client
    monkeypatch.setitem(onnx_app_mod._MODEL_STATE, "integrityVerified", False)
    assert client.get("/ready").status_code == 503


def test_torch_missing_and_wrong_key_no_file_return_401(torch_client):
    client, calls = torch_client
    assert client.post("/predict/disease").status_code == 401
    assert client.post("/predict/disease", headers={"X-ML-API-Key": WRONG_KEY}).status_code == 401
    assert calls["n"] == 0


def test_torch_correct_key_no_file_returns_422_and_valid_runs_200(torch_client):
    client, calls = torch_client
    assert client.post("/predict/disease", headers={"X-ML-API-Key": TEST_KEY}).status_code == 422
    assert calls["n"] == 0
    r = client.post(
        "/predict/disease",
        headers={"X-ML-API-Key": TEST_KEY},
        files={"file": ("leaf.jpg", _make_valid_jpeg_bytes(), "image/jpeg")},
    )
    assert r.status_code == 200
    assert r.json()["predictedClass"] == "normal"
    assert calls["n"] == 1
