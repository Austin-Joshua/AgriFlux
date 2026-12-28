"""
AgriFlux FastAPI Crop Disease Inference Service
-----------------------------------------------
Serves ONLY real trained PyTorch checkpoints (MobileNetV3-Small / EfficientNet-B0).
Returns HTTP 503 honestly when no trained model artifact exists — never fabricates predictions.
"""
from __future__ import annotations

import hmac
import io
import os
import sys
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import numpy as np
from fastapi import FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from PIL import Image, UnidentifiedImageError

MAX_UPLOAD_BYTES = int(os.getenv("DISEASE_MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))
MAX_IMAGE_PIXELS = int(os.getenv("DISEASE_MAX_IMAGE_PIXELS", "25000000"))
MAX_IMAGE_DIM = int(os.getenv("DISEASE_MAX_IMAGE_DIM", "8192"))
MIN_IMAGE_DIM = int(os.getenv("DISEASE_MIN_IMAGE_DIM", "64"))
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}

# Lightweight basic quality thresholds (NOT full out-of-distribution detection)
MIN_BRIGHTNESS = float(os.getenv("DISEASE_MIN_BRIGHTNESS", "15.0"))
MAX_BRIGHTNESS = float(os.getenv("DISEASE_MAX_BRIGHTNESS", "240.0"))
MIN_GRAY_STD = float(os.getenv("DISEASE_MIN_GRAY_STD", "8.0"))

# Provisional temperature & threshold verified strictly on split val.json (775 fit / 775 eval).
# Held-out test.json was NOT touched.
DISEASE_TEMPERATURE = float(os.getenv("DISEASE_TEMPERATURE", "1.1625"))
INCONCLUSIVE_THRESHOLD = float(os.getenv("DISEASE_INCONCLUSIVE_THRESHOLD", "0.70"))

CHECKPOINT_PATH = Path(
    os.getenv(
        "DISEASE_MODEL_PATH",
        str(Path(__file__).resolve().parent.parent / "artifacts" / "disease_model.safetensors"),
    )
)
ML_INTERNAL_API_KEY = os.getenv("ML_INTERNAL_API_KEY", "")

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1"})
# Set ONLY inside the validated __main__ launcher right before uvicorn.run(app, host=loopback).
# Never derived from env vars or ASGI scope["server"] (which reports accepted socket IP, not wildcard bind).
_VERIFIED_LOOPBACK_BIND: bool = False


def _is_production_env() -> bool:
    env_name = (
        os.getenv("ML_ENV") or os.getenv("ENV") or os.getenv("NODE_ENV") or ""
    ).strip().lower()
    return env_name == "production"


def _is_loopback_bind_configured() -> bool:
    bind_host = os.getenv("ML_BIND_HOST", "").strip()
    return bind_host in LOOPBACK_HOSTS


def _is_loopback_client(request: Optional[Request]) -> bool:
    if request is None or request.client is None or not request.client.host:
        return False
    # Never trust X-Forwarded-For / Forwarded / X-Real-IP headers for local bypass authorization.
    return request.client.host.strip() in LOOPBACK_HOSTS


def _is_unauthenticated_local_allowed(request: Optional[Request] = None) -> bool:
    if _is_production_env():
        return False
    if os.getenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", "").strip().lower() != "true":
        return False
    if not _is_loopback_bind_configured():
        return False
    if not _VERIFIED_LOOPBACK_BIND:
        return False
    return _is_loopback_client(request)


def validate_startup_auth() -> None:
    """Fail fast when ML_INTERNAL_API_KEY or production model digests are missing."""
    configured_key = os.getenv("ML_INTERNAL_API_KEY", ML_INTERNAL_API_KEY).strip()
    if _is_production_env():
        if not configured_key:
            raise RuntimeError(
                "ML_INTERNAL_API_KEY must be configured in production. Refusing to start unauthenticated."
            )
        if not os.getenv("EXPECTED_MODEL_SHA256", "").strip():
            raise RuntimeError(
                "EXPECTED_MODEL_SHA256 must be configured in production."
            )
        if not os.getenv("EXPECTED_MODEL_METADATA_SHA256", "").strip():
            raise RuntimeError(
                "EXPECTED_MODEL_METADATA_SHA256 must be configured in production."
            )
        return
    if configured_key:
        return
    bypass = os.getenv("ML_ALLOW_UNAUTHENTICATED_LOCAL", "").strip().lower() == "true"
    if bypass and not _is_loopback_bind_configured():
        raise RuntimeError(
            "ML_ALLOW_UNAUTHENTICATED_LOCAL=true requires ML_BIND_HOST to be explicitly set to 127.0.0.1 or ::1."
        )


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    validate_startup_auth()
    yield


app = FastAPI(title="AgriFlux Disease Inference Service", version="1.1.0", lifespan=_lifespan)

_MODEL_STATE: dict = {"loaded": False, "model": None, "classes": [], "meta": {}, "device": "cpu"}


def _try_load_model() -> None:
    if _MODEL_STATE["loaded"] or not CHECKPOINT_PATH.exists():
        return
    try:
        from service.model_loader import load_safetensors_checkpoint

        require_digests = _is_production_env()
        model, classes, meta, device = load_safetensors_checkpoint(
            CHECKPOINT_PATH,
            require_digests=require_digests,
        )
        _MODEL_STATE.update(
            {
                "loaded": True,
                "integrityVerified": bool(
                    os.getenv("EXPECTED_MODEL_SHA256", "").strip()
                    and os.getenv("EXPECTED_MODEL_METADATA_SHA256", "").strip()
                ),
                "model": model,
                "classes": classes,
                "device": str(device),
                "load_error": None,
                "meta": {
                    "arch": meta.get("arch"),
                    "modelVersion": meta.get("model_version", "unknown"),
                    "trainedAt": meta.get("trained_at"),
                    "bestValAcc": meta.get("best_val_acc"),
                },
            }
        )
    except Exception as exc:
        _MODEL_STATE["loaded"] = False
        _MODEL_STATE["integrityVerified"] = False
        _MODEL_STATE["load_error"] = str(exc)
        print(
            f"[ml-pt] Model load failed ({type(exc).__name__}).",
            file=sys.stderr,
            flush=True,
        )


def _check_internal_auth(x_ml_api_key: Optional[str], request: Optional[Request] = None) -> None:
    expected = os.getenv("ML_INTERNAL_API_KEY", ML_INTERNAL_API_KEY).strip()
    if not expected:
        if _is_unauthenticated_local_allowed(request):
            return
        raise HTTPException(status_code=401, detail="Unauthorized ML service request.")
    provided = x_ml_api_key or ""
    if not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Unauthorized ML service request.")


@app.middleware("http")
async def _enforce_auth_before_body_validation(request: Request, call_next):
    """Reject unauthenticated requests before FastAPI parses multipart bodies or returns 422."""
    path = request.url.path.rstrip("/") or "/"
    must_auth = (
        (path == "/predict/disease" and request.method.upper() == "POST")
        or (path == "/model/info" and request.method.upper() == "GET" and _is_production_env())
    )
    if must_auth:
        try:
            _check_internal_auth(request.headers.get("x-ml-api-key"), request)
        except HTTPException as exc:
            return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
    return await call_next(request)


async def _read_bounded(file: UploadFile, max_bytes: int) -> bytes:
    """Read upload in bounded chunks so oversized payloads cannot exhaust memory."""
    chunks: list[bytes] = []
    total = 0
    chunk_size = 64 * 1024
    while True:
        chunk = await file.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Image exceeds maximum upload size ({max_bytes // (1024 * 1024)} MB).",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _validate_image_quality(rgb: Image.Image) -> None:
    """Reject blank, low-variance, severely dark, or severely overexposed images.

    Note: This is a lightweight image-quality gate, NOT full out-of-distribution detection.
    """
    gray = np.asarray(rgb.convert("L"), dtype=np.float32)
    mean_lum = float(gray.mean())
    std_lum = float(gray.std())
    if std_lum < MIN_GRAY_STD and MIN_BRIGHTNESS <= mean_lum <= MAX_BRIGHTNESS:
        raise HTTPException(
            status_code=400,
            detail="Image appears blank or has insufficient visual detail. Please capture a clear leaf photo.",
        )
    if mean_lum < MIN_BRIGHTNESS:
        raise HTTPException(
            status_code=400,
            detail="Image is too dark for reliable analysis. Please capture the leaf in better lighting.",
        )
    if mean_lum > MAX_BRIGHTNESS:
        raise HTTPException(
            status_code=400,
            detail="Image is severely overexposed. Please avoid direct glare and retake the photo.",
        )


@app.get("/health")
def health() -> dict:
    _try_load_model()
    return {
        "status": "ok" if _MODEL_STATE["loaded"] else "model_missing",
        "modelLoaded": _MODEL_STATE["loaded"],
        "checkpointExists": CHECKPOINT_PATH.exists(),
        "device": _MODEL_STATE["device"],
        "temperature": DISEASE_TEMPERATURE,
        "inconclusiveThreshold": INCONCLUSIVE_THRESHOLD,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/ready")
def ready() -> dict:
    _try_load_model()
    if not _MODEL_STATE["loaded"]:
        raise HTTPException(
            status_code=503,
            detail="Service is not ready for inference.",
        )
    if _is_production_env() and not _MODEL_STATE.get("integrityVerified", False):
        raise HTTPException(
            status_code=503,
            detail="Service is not ready for inference.",
        )
    return {
        "ready": True,
        "status": "ready",
        "modelLoaded": True,
        "integrityVerified": bool(_MODEL_STATE.get("integrityVerified", False)),
        "modelVersion": _MODEL_STATE["meta"].get("modelVersion", "unknown"),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/model/info")
def model_info(
    request: Request,
    x_ml_api_key: Optional[str] = Header(default=None),
) -> dict:
    if _is_production_env():
        _check_internal_auth(x_ml_api_key, request)
    _try_load_model()
    if not _MODEL_STATE["loaded"]:
        raise HTTPException(
            status_code=503,
            detail="No trained disease detection model artifact is loaded.",
        )
    return {
        "loaded": True,
        "supportedClasses": _MODEL_STATE["classes"],
        "inconclusiveThreshold": INCONCLUSIVE_THRESHOLD,
        "temperature": DISEASE_TEMPERATURE,
        "scoreType": "temperature_scaled_softmax" if DISEASE_TEMPERATURE != 1.0 else "raw_softmax",
        **_MODEL_STATE["meta"],
    }


@app.post("/predict/disease")
async def predict_disease(
    request: Request,
    file: UploadFile = File(...),
    x_ml_api_key: Optional[str] = Header(default=None),
) -> dict:
    _check_internal_auth(x_ml_api_key, request)

    # 1. Validate declared MIME type
    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported image format: '{content_type}'. Allowed: image/jpeg, image/png, image/webp.",
        )

    # 2. Bounded upload read (prevents memory exhaustion on oversized uploads)
    raw = await _read_bounded(file, MAX_UPLOAD_BYTES)
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty.")

    # 3. Verify real decoded image format, integrity, bomb limits & dimensions
    try:
        with Image.open(io.BytesIO(raw)) as img:
            detected_format = (img.format or "").upper()
            if detected_format not in ALLOWED_FORMATS:
                raise HTTPException(
                    status_code=415,
                    detail=f"Decoded image format '{detected_format or 'unknown'}' is not allowed.",
                )
            img.verify()
        with Image.open(io.BytesIO(raw)) as img:
            detected_format = (img.format or "").upper()
            if detected_format not in ALLOWED_FORMATS:
                raise HTTPException(
                    status_code=415,
                    detail=f"Decoded image format '{detected_format or 'unknown'}' is not allowed.",
                )
            rgb = img.convert("RGB")
            w, h = rgb.size
    except HTTPException:
        raise
    except Image.DecompressionBombError:
        raise HTTPException(
            status_code=400,
            detail="Image resolution exceeds safe processing limits.",
        )
    except (UnidentifiedImageError, OSError, Exception):
        raise HTTPException(status_code=400, detail="Uploaded file is corrupt or not a valid image.")

    if w < MIN_IMAGE_DIM or h < MIN_IMAGE_DIM:
        raise HTTPException(
            status_code=400,
            detail=f"Image dimensions ({w}x{h}) are too small. Minimum required: {MIN_IMAGE_DIM}x{MIN_IMAGE_DIM}px.",
        )
    if w > MAX_IMAGE_DIM or h > MAX_IMAGE_DIM:
        raise HTTPException(
            status_code=400,
            detail=f"Image dimensions ({w}x{h}) exceed maximum allowed ({MAX_IMAGE_DIM}x{MAX_IMAGE_DIM}px).",
        )
    if w * h > MAX_IMAGE_PIXELS:
        raise HTTPException(
            status_code=400,
            detail="Image resolution exceeds safe processing limits.",
        )

    # 4. Lightweight image-quality gate
    _validate_image_quality(rgb)

    # 5. Require genuine trained model checkpoint (never fabricate predictions)
    _try_load_model()
    if not _MODEL_STATE["loaded"]:
        raise HTTPException(
            status_code=503,
            detail="Trained crop disease model artifact is not loaded. Real inference is unavailable.",
        )

    import torch
    from disease.train import build_transforms

    preprocess = build_transforms(train=False)
    tensor = preprocess(rgb).unsqueeze(0).to(_MODEL_STATE["device"])

    temperature = float(os.getenv("DISEASE_TEMPERATURE", str(DISEASE_TEMPERATURE)))
    if temperature <= 0:
        temperature = 1.0
    threshold = float(os.getenv("DISEASE_INCONCLUSIVE_THRESHOLD", str(INCONCLUSIVE_THRESHOLD)))

    with torch.no_grad():
        logits = _MODEL_STATE["model"](tensor)
        raw_probs = torch.softmax(logits, dim=1).squeeze(0).cpu().tolist()
        cal_probs = torch.softmax(logits / temperature, dim=1).squeeze(0).cpu().tolist()

    classes: list[str] = _MODEL_STATE["classes"]
    ranked = sorted(
        [
            {
                "class": c,
                "confidence": round(float(cp), 4),
                "rawConfidence": round(float(rp), 4),
            }
            for c, cp, rp in zip(classes, cal_probs, raw_probs)
        ],
        key=lambda x: x["confidence"],
        reverse=True,
    )
    top = ranked[0]
    is_inconclusive = top["confidence"] < threshold

    return {
        "status": "inconclusive" if is_inconclusive else "ok",
        "predictedClass": None if is_inconclusive else top["class"],
        "confidence": top["confidence"],
        "rawConfidence": top["rawConfidence"],
        "temperature": round(temperature, 4),
        "scoreType": "temperature_scaled_softmax" if temperature != 1.0 else "raw_softmax",
        "inconclusiveThreshold": threshold,
        "alternatives": ranked[:3],
        "modelVersion": _MODEL_STATE["meta"].get("modelVersion", "unknown"),
        "supportedClasses": classes,
        "inferenceTimestamp": datetime.now(timezone.utc).isoformat(),
        "limitations": [
            "Model confidence is a softmax/temperature-scaled score, NOT a guaranteed diagnostic certainty.",
            "Basic image-quality checks do not constitute full out-of-distribution detection.",
            "Trained for supported paddy/rice leaf classes only; verify symptoms with a qualified agronomist before applying pesticides.",
        ],
    }


if __name__ == "__main__":
    import uvicorn

    bind_host = os.getenv("ML_BIND_HOST", "127.0.0.1").strip()
    os.environ["ML_BIND_HOST"] = bind_host
    port = int(os.getenv("ML_PORT", "8001"))
    validate_startup_auth()
    _VERIFIED_LOOPBACK_BIND = bind_host in LOOPBACK_HOSTS
    uvicorn.run(app, host=bind_host, port=port)
