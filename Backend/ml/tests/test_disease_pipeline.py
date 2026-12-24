"""Pytest suite for AgriFlux Phase 4 FastAPI inference & dataset prep validation."""
from __future__ import annotations

import io
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

ML_ROOT = Path(__file__).resolve().parent.parent
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from disease.prepare_dataset import prepare_dataset  # noqa: E402
from service import app as app_mod  # noqa: E402

client = TestClient(app_mod.app, client=("127.0.0.1", 50000))


@pytest.fixture(autouse=True)
def _allow_dev_unauth(monkeypatch):
    """Enable explicit loopback-only dev opt-in for pipeline tests (auth tested separately)."""
    monkeypatch.delenv("ML_ENV", raising=False)
    monkeypatch.delenv("ENV", raising=False)
    monkeypatch.delenv("NODE_ENV", raising=False)
    monkeypatch.setenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", "true")
    monkeypatch.setenv("ML_BIND_HOST", "127.0.0.1")
    monkeypatch.setattr(app_mod, "_VERIFIED_LOOPBACK_BIND", True)


def _make_jpeg_bytes(w: int = 128, h: int = 128, color=(50, 160, 50)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), color=color).save(buf, format="JPEG")
    return buf.getvalue()


def _make_textured_jpeg_bytes(w: int = 128, h: int = 128) -> bytes:
    import numpy as np

    rng = np.random.default_rng(42)
    arr = rng.integers(30, 210, size=(h, w, 3), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="RGB").save(buf, format="JPEG")
    return buf.getvalue()


def _isolate_missing_model(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setattr(app_mod, "CHECKPOINT_PATH", tmp_path / "does_not_exist.safetensors")
    monkeypatch.setitem(app_mod._MODEL_STATE, "loaded", False)
    monkeypatch.setitem(app_mod._MODEL_STATE, "model", None)
    monkeypatch.setitem(app_mod._MODEL_STATE, "classes", [])
    monkeypatch.setitem(app_mod._MODEL_STATE, "meta", {})


def test_health_reports_missing_model_honestly(monkeypatch, tmp_path: Path):
    _isolate_missing_model(monkeypatch, tmp_path)
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["modelLoaded"] is False
    assert body["status"] == "model_missing"


def test_model_info_returns_503_when_untrained(monkeypatch, tmp_path: Path):
    _isolate_missing_model(monkeypatch, tmp_path)
    res = client.get("/model/info")
    assert res.status_code == 503


def test_rejects_unsupported_mime_type():
    res = client.post(
        "/predict/disease",
        files={"file": ("doc.txt", b"not an image", "text/plain")},
    )
    assert res.status_code == 415


def test_rejects_corrupt_image():
    res = client.post(
        "/predict/disease",
        files={"file": ("bad.jpg", b"corrupt-jpeg-bytes", "image/jpeg")},
    )
    assert res.status_code == 400


def test_rejects_too_small_image():
    tiny = _make_jpeg_bytes(w=16, h=16)
    res = client.post(
        "/predict/disease",
        files={"file": ("tiny.jpg", tiny, "image/jpeg")},
    )
    assert res.status_code == 400


def test_valid_image_returns_503_without_trained_model(monkeypatch, tmp_path: Path):
    _isolate_missing_model(monkeypatch, tmp_path)
    valid = _make_textured_jpeg_bytes(w=128, h=128)
    res = client.post(
        "/predict/disease",
        files={"file": ("leaf.jpg", valid, "image/jpeg")},
    )
    assert res.status_code == 503
    assert "not loaded" in res.json()["detail"].lower()


def test_dataset_prep_rejects_missing_dir(tmp_path: Path):
    with pytest.raises(FileNotFoundError):
        prepare_dataset(tmp_path / "missing", tmp_path / "out")


def test_dataset_prep_validates_dedupes_and_checks_leakage(tmp_path: Path):
    ds = tmp_path / "paddy"
    for cls, color_base in (("normal", 10), ("blast", 120)):
        cdir = ds / cls
        cdir.mkdir(parents=True)
        for i in range(6):
            img = Image.new("RGB", (80, 80), color=(color_base + i * 18, 120, 40 + i * 15))
            img.save(cdir / f"img_{i}.png")
        # Exact duplicate file
        Image.new("RGB", (80, 80), color=(color_base, 120, 40)).save(cdir / "dup.png")
        # Corrupt file
        (cdir / "corrupt.jpg").write_bytes(b"broken")

    report = prepare_dataset(ds, tmp_path / "splits", val_ratio=0.17, test_ratio=0.17, seed=7)
    assert report["total_valid"] == 12
    assert report["rejected"]["duplicates"] == 2
    assert report["rejected"]["corrupt"] == 2
    assert report["leakage_check"]["train_val_overlap"] == 0
    assert report["leakage_check"]["train_test_overlap"] == 0
    assert report["leakage_check"]["val_test_overlap"] == 0
