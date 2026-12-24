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
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import numpy as np
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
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
    os.getenv("DISEASE_MODEL_PATH", str(Path(__file__).resolve().parent.parent / "artifacts" / "disease_model.pt"))
)
ML_INTERNAL_API_KEY = os.getenv("ML_INTERNAL_API_KEY", "")

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

app = FastAPI(title="AgriFlux Disease Inference Service", version="1.1.0")

_MODEL_STATE: dict = {"loaded": False, "model": None, "classes": [], "meta": {}, "device": "cpu"}


def _try_load_model() -> None:
    if _MODEL_STATE["loaded"] or not CHECKPOINT_PATH.exists():
        return
    try:
        import torch
        from disease.train import build_model

        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        ckpt = torch.load(CHECKPOINT_PATH, map_location=device, weights_only=False)
        classes: list[str] = ckpt["classes"]
        model = build_model(ckpt["arch"], num_classes=len(classes), pretrained=False).to(device)
        model.load_state_dict(ckpt["state_dict"])
        model.eval()
        _MODEL_STATE.update(
            {
                "loaded": True,
                "model": model,
                "classes": classes,
                "device": str(device),
                "meta": {
                    "arch": ckpt.get("arch"),
                    "modelVersion": ckpt.get("model_version", "unknown"),
                    "trainedAt": ckpt.get("trained_at"),
                    "bestValAcc": ckpt.get("best_val_acc"),
                },
            }
        )
    except Exception as exc:
        _MODEL_STATE["load_error"] = str(exc)


def _check_internal_auth(x_ml_api_key: Optional[str]) -> None:
    expected = os.getenv("ML_INTERNAL_API_KEY", ML_INTERNAL_API_KEY)
    if expected:
        provided = x_ml_api_key or ""
        if not hmac.compare_digest(provided, expected):
            raise HTTPException(status_code=401, detail="Unauthorized ML service request.")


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


@app.get("/model/info")
def model_info() -> dict:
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
    file: UploadFile = File(...),
    x_ml_api_key: Optional[str] = Header(default=None),
) -> dict:
    _check_internal_auth(x_ml_api_key)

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
