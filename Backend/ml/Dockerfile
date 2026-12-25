# AgriFlux Production CPU-Only FastAPI Disease Inference Service
# Build context: Backend/ml
#   docker build -t agriflux-ml-inference Backend/ml
#
# Model binaries (disease_model.safetensors + .safetensors.json) are NOT baked
# into this image. Mount them at /models (e.g. Render Persistent Disk) or fetch
# from private object storage before startup, with EXPECTED_MODEL_SHA256 and
# EXPECTED_MODEL_METADATA_SHA256 set in trusted service environment variables.

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    ML_ENV=production \
    DISEASE_MODEL_PATH=/models/disease_model.safetensors

WORKDIR /app

# Install CPU-only PyTorch wheels first (patches GHSA-v32g-mr63-3j83; no CUDA).
COPY requirements-inference.txt ./
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu \
      torch==2.15.0+cpu \
      torchvision==0.29.1+cpu \
 && pip install --no-cache-dir -r requirements-inference.txt

# Copy only runtime inference source modules (never .venv, datasets, or .pt files).
COPY disease/__init__.py disease/train.py ./disease/
COPY service/__init__.py service/app.py service/model_loader.py ./service/
COPY scripts/fetch_model_release.py ./scripts/fetch_model_release.py

# Create unprivileged runtime user with Render Docker SSH prerequisites and /models mount dir.
RUN useradd --create-home --shell /bin/bash --uid 1001 agriflux \
 && mkdir -p /home/agriflux/.ssh /models \
 && chmod 700 /home/agriflux/.ssh \
 && chown -R agriflux:agriflux /app /models /home/agriflux/.ssh

USER agriflux

EXPOSE 10000

# Production download mode runs fetch_model_release.py ONLY when GITHUB_MODEL_TOKEN
# is configured, pointing DISEASE_MODEL_PATH at the atomically activated version.
# Otherwise local /models mount behavior is preserved unchanged.
# Direct Uvicorn launch keeps _VERIFIED_LOOPBACK_BIND=False so authentication
# is strictly enforced in production. Single worker keeps one model copy in RAM.
CMD ["sh", "-c", "if [ -n \"${GITHUB_MODEL_TOKEN:-}\" ]; then python /app/scripts/fetch_model_release.py || exit 1; export DISEASE_MODEL_PATH=/models/current/disease_model.safetensors; fi; exec uvicorn service.app:app --host 0.0.0.0 --port ${PORT:-10000} --workers 1"]
