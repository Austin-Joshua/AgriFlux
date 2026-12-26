# AgriFlux — Architecture Audit (`AGRIFLUX_ARCHITECTURE_AUDIT.md`)

**Mode:** Read-only source inspection (`2026-12-26`, baseline `df3f65d6`).

## Actual Inventory
- **Frontend:** React `18.3.1`, Vite `8.4.6` (Rolldown), React Router `7.18.8`, Tailwind `3.4.1`, Framer Motion `12.35.0`, `i18next 27.2.16` (6 locales × `1,375` keys). `34` pages, `23` shared components (plus `4` landing-specific components in `Frontend/src/components/landing/`).
- **Backend:** Express `4.22.3` / TypeScript modular monolith — `20` route files, `18` controllers, `20` services, `1` middleware file, `30` Mongoose models (`Database/Models/`).
- **ML Inference:** Python `3.12` FastAPI — production ONNX Runtime `1.32.0` (`Dockerfile.onnx`, `438 MB`, zero `torch`/`cuda`/`setuptools`), separate private GitHub Release (`Austin-Joshua/AgriFlux-Model-Assets`, tag `efficientnet-b0-paddy-v1-onnx`), Safetensors retained as canonical source.

## Key Findings

| ID | Severity | Affected Area | Evidence & Status | Impact | Recommendation |
|---|---|---|---|---|---|
| **ARC-01** | Medium | `Frontend/src/App.tsx` | **Verified implemented (alias duplication):** 15+ duplicate route aliases (`/soil`, `/soil-advisor`, `/soil-intelligence`, etc.) | Confusing canonical URLs & nav matching | Consolidate to canonical paths with `<Navigate replace>` redirects |
| **ARC-02** | Medium | `Frontend/src/components/Sidebar.tsx` | **Verified implemented:** `20` flat ungrouped Farmer nav items | High cognitive load for first-time farmers | Group into logical sections (Phase 04+) |
| **ARC-03** | Medium | `Backend/src/controllers/iot.controller.ts` & `server.ts` | **Partially implemented:** Socket.IO command handling and REST logic share `issueActuatorCommand()`, but `server.ts` is `593` lines combining init, CORS, Socket.IO, routes, and startup | Harder maintainability & testing | Extract Socket.IO handlers into dedicated module |
| **ARC-04** | Low | `Backend/ml/predict_yield.py` | **Verified implemented (legacy stub):** 29-line NPK linear template, not wired to `feature_schema.json` | Confusing vs authoritative `prepare_apy_dataset.py` + `weather_integration.py` | Keep separate until real trained artifact exists |
| **ARC-05** | Low | `Backend/ml/yield_model/prepare_yield_dataset.py` | **Verified implemented (dual feature builder):** Houses `QuotaLedger` + chunked downloader AND an older feature builder with divergent names/semantics | Risk of training on wrong lag/weather definitions | Use exclusively for Open-Meteo downloading; train from `prepare_apy_dataset.py` + `weather_integration.py` |
| **ARC-06** | Informational | Root `Dockerfile` | **Verified implemented:** Uses `node:20-alpine`; actual Render Node deployment path not verifiable locally | Potential runtime mismatch vs Node `22+` (`firebase-admin@14`) | Confirm Render build path before changing |
