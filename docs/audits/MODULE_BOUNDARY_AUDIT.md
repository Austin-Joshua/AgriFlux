# AgriFlux — Module Boundary Audit (`MODULE_BOUNDARY_AUDIT.md`)

**Date:** `2026-12-26` · **Status:** **PASSED (Coherent Layered Separation)**

- **Frontend (`Frontend/src/`):** Clear boundaries between `pages/`, `components/`, `context/`, `i18n/locales/` (6 × `2,321` keys), `services/`, `styles/`, and `utils/`. Dead/unused files removed (`9` files, ~6.0 MB / ~3,797 lines).
- **Backend (`Backend/src/`):** Clean Express separation: `routes/` (20 routers) → `middleware/` (`auth`, `requireRole`, `iotDeviceAuth`) → `controllers/` → `services/` (`FieldIntelligenceService`, `market.service`, `disease-advisory.service`, `blockchain.service`, `iot-domain.service`, `ai.service`) → `Database/Models/` (30 Mongoose models).
- **ML (`Backend/ml/`):** Isolated Python subsystem separating `service/` (FastAPI ONNX/PyTorch), `disease/`, `yield_model/`, `scripts/`, `tests/`, and `reports/`.
- **Minor Maintainability Note:** Vite `index-*.js` chunk is `1,316.59 kB` minified (`316.85 kB` gzip) — optional future code-splitting improvement.
