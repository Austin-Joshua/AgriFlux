"""Phase 3 ML diagnostics & integrity regression tests."""
from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from service import app as pt_app
from service import onnx_app

ARTIFACTS_DIR = Path(__file__).resolve().parent.parent / "artifacts"


def test_onnx_try_load_failure_logs_sanitized_error_and_fails_closed(monkeypatch, capsys) -> None:
    """_try_load_model logs only the exception class name (no secret/digest) and stays unloaded."""
    orig_state = dict(onnx_app._MODEL_STATE)
    orig_path = onnx_app.CHECKPOINT_PATH
    try:
        monkeypatch.setenv("ML_ENV", "production")
        monkeypatch.setenv("EXPECTED_MODEL_SHA256", "0" * 64)
        monkeypatch.setenv("EXPECTED_MODEL_METADATA_SHA256", "f" * 64)
        onnx_app.CHECKPOINT_PATH = ARTIFACTS_DIR / "disease_model.onnx"
        onnx_app._MODEL_STATE.update(
            {"loaded": False, "integrityVerified": False, "session": None, "load_error": None}
        )

        client = TestClient(onnx_app.app)
        resp = client.get("/ready")
        assert resp.status_code == 503
        assert onnx_app._MODEL_STATE["loaded"] is False
        assert onnx_app._MODEL_STATE["integrityVerified"] is False

        captured = capsys.readouterr()
        assert "[ml-onnx] Model load failed (" in captured.err
        # Must never print configured digests or secrets
        assert ("0" * 64) not in captured.err
        assert ("f" * 64) not in captured.err
    finally:
        onnx_app.CHECKPOINT_PATH = orig_path
        onnx_app._MODEL_STATE.clear()
        onnx_app._MODEL_STATE.update(orig_state)


def test_pt_try_load_tampered_digest_logs_sanitized_error_and_fails_closed(
    monkeypatch, capsys
) -> None:
    """PyTorch loader logs only exception class name on tampered SHA-256 and returns 503."""
    orig_state = dict(pt_app._MODEL_STATE)
    orig_path = pt_app.CHECKPOINT_PATH
    try:
        monkeypatch.setenv("ML_ENV", "production")
        monkeypatch.setenv("EXPECTED_MODEL_SHA256", "0" * 64)
        monkeypatch.setenv("EXPECTED_MODEL_METADATA_SHA256", "f" * 64)
        pt_app.CHECKPOINT_PATH = ARTIFACTS_DIR / "disease_model.safetensors"
        pt_app._MODEL_STATE.update(
            {"loaded": False, "integrityVerified": False, "model": None, "load_error": None}
        )

        client = TestClient(pt_app.app)
        resp = client.get("/ready")
        assert resp.status_code == 503
        assert pt_app._MODEL_STATE["loaded"] is False
        assert pt_app._MODEL_STATE["integrityVerified"] is False

        captured = capsys.readouterr()
        assert "[ml-pt] Model load failed (" in captured.err
        assert ("0" * 64) not in captured.err
        assert ("f" * 64) not in captured.err
    finally:
        pt_app.CHECKPOINT_PATH = orig_path
        pt_app._MODEL_STATE.clear()
        pt_app._MODEL_STATE.update(orig_state)
