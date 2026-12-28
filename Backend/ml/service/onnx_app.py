"""
AgriFlux FastAPI Crop Disease Inference Service — ONNX Runtime CPU Edition
--------------------------------------------------------------------------
Zero PyTorch / zero torchvision / zero CUDA runtime.
Preserves identical API routes, schemas, fail-closed authentication,
SHA-256 integrity checks, image validation, and temperature calibration.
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

MIN_BRIGHTNESS = float(os.getenv("DISEASE_MIN_BRIGHTNESS", "15.0"))
MAX_BRIGHTNESS = float(os.getenv("DISEASE_MAX_BRIGHTNESS", "240.0"))
MIN_GRAY_STD = float(os.getenv("DISEASE_MIN_GRAY_STD", "8.0"))

DISEASE_TEMPERATURE = float(os.getenv("DISEASE_TEMPERATURE", "1.1625"))
INCONCLUSIVE_THRESHOLD = float(os.getenv("DISEASE_INCONCLUSIVE_THRESHOLD", "0.70"))

CHECKPOINT_PATH = Path(
    os.getenv(
        "DISEASE_MODEL_PATH",
        str(Path(__file__).resolve().parent.parent / "artifacts" / "disease_model.onnx"),
    )
)
ML_INTERNAL_API_KEY = os.getenv("ML_INTERNAL_API_KEY", "")

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS


def _is_production_env() -> bool:
    env_name = (
        os.getenv("ML_ENV") or os.getenv("ENV") or os.getenv("NODE_ENV") or ""
    ).strip().lower()
    return env_name == "production"


def validate_startup_auth() -> None:
    configured_key = os.getenv("ML_INTERNAL_API_KEY", ML_INTERNAL_API_KEY).strip()
    if _is_production_env():
        if not configured_key:
            raise RuntimeError(
                "ML_INTERNAL_API_KEY must be configured in production. Refusing to start unauthenticated."
            )
        if not os.getenv("EXPECTED_MODEL_SHA256", "").strip():
            raise RuntimeError("EXPECTED_MODEL_SHA256 must be configured in production.")
        if not os.getenv("EXPECTED_MODEL_METADATA_SHA256", "").strip():
            raise RuntimeError("EXPECTED_MODEL_METADATA_SHA256 must be configured in production.")


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    validate_startup_auth()
    yield


app = FastAPI(title="AgriFlux Disease Inference Service (ONNX CPU)", version="1.2.0", lifespan=_lifespan)

_MODEL_STATE: dict = {
    "loaded": False,
    "integrityVerified": False,
    "session": None,
    "classes": [],
    "meta": {},
    "input_name": "input",
    "output_name": "logits",
    "device": "cpu",
}


def _check_internal_auth(x_ml_api_key: Optional[str]) -> None:
    expected = os.getenv("ML_INTERNAL_API_KEY", ML_INTERNAL_API_KEY).strip()
    if not expected:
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
            _check_internal_auth(request.headers.get("x-ml-api-key"))
        except HTTPException as exc:
            return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
    return await call_next(request)


def _try_load_model() -> None:
    if _MODEL_STATE["loaded"] or not CHECKPOINT_PATH.exists():
        return
    try:
        from service.onnx_model_loader import load_onnx_model

        session, classes, meta = load_onnx_model(
            CHECKPOINT_PATH,
            require_digests=_is_production_env(),
        )
        _MODEL_STATE.update(
            {
                "loaded": True,
                "integrityVerified": bool(
                    os.getenv("EXPECTED_MODEL_SHA256", "").strip()
                    and os.getenv("EXPECTED_MODEL_METADATA_SHA256", "").strip()
                ),
                "session": session,
                "classes": classes,
                "input_name": meta["input_name"],
                "output_name": meta["output_name"],
                "load_error": None,
                "meta": {
                    "arch": meta.get("architecture"),
                    "modelVersion": meta.get("model_version", "unknown"),
                    "preprocessing": meta.get("preprocessing"),
                },
            }
        )
    except Exception as exc:
        _MODEL_STATE["loaded"] = False
        _MODEL_STATE["integrityVerified"] = False
        _MODEL_STATE["load_error"] = str(exc)
        print(
            f"[ml-onnx] Model load failed ({type(exc).__name__}).",
            file=sys.stderr,
            flush=True,
        )


def _preprocess_rgb(rgb: Image.Image) -> np.ndarray:
    """Exact replica of torchvision Resize(256) + CenterCrop(224) + ToTensor + Normalize."""
    prep = _MODEL_STATE["meta"].get("preprocessing") or {}
    short_edge = int(prep.get("resize_short_edge", 256))
    crop_size = int(prep.get("center_crop", 224))
    mean = np.asarray(prep.get("mean", [0.485, 0.456, 0.406]), dtype=np.float32)
    std = np.asarray(prep.get("std", [0.229, 0.224, 0.225]), dtype=np.float32)

    w, h = rgb.size
    if w <= h:
        new_w = short_edge
        new_h = int(round(h * (short_edge / w)))
    else:
        new_h = short_edge
        new_w = int(round(w * (short_edge / h)))
    resized = rgb.resize((new_w, new_h), Image.Resampling.BILINEAR)

    left = (new_w - crop_size) // 2
    top = (new_h - crop_size) // 2
    cropped = resized.crop((left, top, left + crop_size, top + crop_size))

    arr = np.asarray(cropped, dtype=np.float32) / 255.0
    arr = (arr - mean) / std
    arr = np.transpose(arr, (2, 0, 1))
    return np.expand_dims(arr, axis=0).astype(np.float32)


def _softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - np.max(x))
    return e / np.sum(e)


async def _read_bounded(file: UploadFile, max_bytes: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(64 * 1024)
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
    return {
        "status": "ok" if _MODEL_STATE["loaded"] else "model_missing",
        "modelLoaded": _MODEL_STATE["loaded"],
        "checkpointExists": CHECKPOINT_PATH.exists(),
        "device": "cpu",
        "runtime": "onnxruntime",
        "temperature": DISEASE_TEMPERATURE,
        "inconclusiveThreshold": INCONCLUSIVE_THRESHOLD,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/ready")
def ready() -> dict:
    _try_load_model()
    if not _MODEL_STATE["loaded"]:
        raise HTTPException(status_code=503, detail="Service is not ready for inference.")
    if _is_production_env() and not _MODEL_STATE.get("integrityVerified", False):
        raise HTTPException(status_code=503, detail="Service is not ready for inference.")
    return {
        "ready": True,
        "status": "ready",
        "modelLoaded": True,
        "integrityVerified": bool(_MODEL_STATE.get("integrityVerified", False)),
        "modelVersion": _MODEL_STATE["meta"].get("modelVersion", "unknown"),
        "runtime": "onnxruntime",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/model/info")
def model_info(x_ml_api_key: Optional[str] = Header(default=None)) -> dict:
    if _is_production_env():
        _check_internal_auth(x_ml_api_key)
    _try_load_model()
    if not _MODEL_STATE["loaded"]:
        raise HTTPException(status_code=503, detail="No trained disease detection model artifact is loaded.")
    return {
        "loaded": True,
        "supportedClasses": _MODEL_STATE["classes"],
        "inconclusiveThreshold": INCONCLUSIVE_THRESHOLD,
        "temperature": DISEASE_TEMPERATURE,
        "scoreType": "temperature_scaled_softmax" if DISEASE_TEMPERATURE != 1.0 else "raw_softmax",
        "arch": _MODEL_STATE["meta"].get("arch"),
        "modelVersion": _MODEL_STATE["meta"].get("modelVersion", "unknown"),
        "runtime": "onnxruntime",
    }


@app.post("/predict/disease")
async def predict_disease(
    request: Request,  # noqa: ARG001
    file: UploadFile = File(...),
    x_ml_api_key: Optional[str] = Header(default=None),
) -> dict:
    _check_internal_auth(x_ml_api_key)

    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported image format: '{content_type}'. Allowed: image/jpeg, image/png, image/webp.",
        )

    raw = await _read_bounded(file, MAX_UPLOAD_BYTES)
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty.")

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
        raise HTTPException(status_code=400, detail="Image resolution exceeds safe processing limits.")
    except (UnidentifiedImageError, OSError, Exception):
        raise HTTPException(status_code=400, detail="Uploaded file is corrupt or not a valid image.")

    if w < MIN_IMAGE_DIM or h < MIN_IMAGE_DIM:
        raise HTTPException(
            status_code=400,
            detail=f"Image dimensions ({w}x{h}) are too small. Minimum required: {MIN_IMAGE_DIM}x{MIN_IMAGE_DIM}px.",
        )
    if w > MAX_IMAGE_DIM or h > MAX_IMAGE_DIM or w * h > MAX_IMAGE_PIXELS:
        raise HTTPException(status_code=400, detail="Image resolution exceeds safe processing limits.")

    _validate_image_quality(rgb)

    _try_load_model()
    if not _MODEL_STATE["loaded"]:
        raise HTTPException(
            status_code=503,
            detail="Trained crop disease model artifact is not loaded. Real inference is unavailable.",
        )

    tensor = _preprocess_rgb(rgb)
    logits = _MODEL_STATE["session"].run(
        [_MODEL_STATE["output_name"]],
        {_MODEL_STATE["input_name"]: tensor},
    )[0][0]

    temperature = float(os.getenv("DISEASE_TEMPERATURE", str(DISEASE_TEMPERATURE)))
    if temperature <= 0:
        temperature = 1.0
    threshold = float(os.getenv("DISEASE_INCONCLUSIVE_THRESHOLD", str(INCONCLUSIVE_THRESHOLD)))

    raw_probs = _softmax(logits)
    cal_probs = _softmax(logits / temperature)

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
