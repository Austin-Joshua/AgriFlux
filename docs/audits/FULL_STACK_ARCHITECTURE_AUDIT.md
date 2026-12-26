# AgriFlux — Full-Stack Architecture Audit (`FULL_STACK_ARCHITECTURE_AUDIT.md`)

**Date:** `2026-12-26` · **Branch:** `main` (`HEAD=13786668`)

```mermaid
flowchart LR
  User["Browser (6 Languages)"] --> FE["Frontend: React + Vite + TS (Vercel)"]
  FE -->|"HTTPS + Bearer JWT"| BE["Backend: Express + TS (Render Free)"]
  BE --> DB["MongoDB Atlas (agriflux)"]
  BE -->|"POST /predict/disease (X-ML-API-Key)"| ML["ML Service: FastAPI ONNX CPU (Render Free)"]
  BE --> EXT["Gemini / Open-Meteo / AGMARKNET / Firebase Admin"]
  ESP["ESP32 IoT Device"] -->|"x-iot-api-key"| BE
```

## Layer Summary
- **Frontend (`Frontend/`):** React 18, TypeScript, Vite 8.4, Tailwind CSS, `react-router-dom`, `i18next` (`6` locales × `2,321` keys).
- **Backend (`Backend/`):** Express 4, TypeScript, Mongoose 9, HS256 JWT (`algorithms: ['HS256']`), Firebase Admin ID-token verification, Socket.IO with scoped rooms, Helmet/CORS/rate-limiting/HPP.
- **ML (`Backend/ml/`):** FastAPI + ONNX Runtime CPU (`efficientnet_b0-paddy-v1`), private GitHub Release SHA-256 verification on boot.
- **Database (`Database/Models/`):** `30` Mongoose schemas (`10` non-empty post-cleanup, including `quarantined_fieldrecommendations: 3`).
- **Verdict:** **VERIFIED — RELEASE READY WITH LIMITATIONS**.
