# AgriFlux — Technical Roadmap (`AGRIFLUX_TECHNICAL_ROADMAP.md`)

**Sequenced by risk, data integrity, and zero-cost constraint (`$0/mo`).**

## Immediate (Data & Security)
1. **Complete `Virudhunagar` base weather cache (`37 → 38/38`)** after `2026-12-26 ~20:20:03 IST` (`678` est. weighted calls; verify via `--dry-run` first).
2. **Run `weather_integration.validate_and_join_weather()`** on all `38/38` districts to validate zero missing/null weather cells (`training_ready == true`).
3. **Provision `agriflux-ml` on Render Free (`$0/mo`):** Create fine-grained `GITHUB_MODEL_TOKEN` (`Contents: Read-only` on `Austin-Joshua/AgriFlux-Model-Assets`), deploy `Backend/ml/Dockerfile.onnx`, wire `ML_SERVICE_URL` / `ML_INTERNAL_API_KEY` / `ML_SERVICE_TIMEOUT_MS=90000` on `agriflux-backend`, live-test cold start & auth matrix.

## Short-Term (Product & UI)
4. **Review & approve Phase 02.1/02.2 Landing Page** (preview locally in browser across `320px–1440px` and 6 languages before committing).
5. **Phase 03 — Auth Pages** (`AuthLayout`, `Login`, `Register`, `ForgotPassword`, fix `ProtectedRoute` garbled emoji).
6. **Phase 04 — App Shell & Farmer Core** (grouped `Sidebar`, `Header`, `Dashboard`, `FarmManagement`, `FarmOperations`).
7. **Yield Model Training** (`train_yield_model.py` using `sklearn` pipelines on authoritative `13`-predictor schema once `38/38` join passes).

## Medium-Term (Hardening & Cleanup)
8. **CORS origin cleanup** (`citizenone.vercel.app` & legacy `agriflux.vercel.app` after owner confirmation).
9. **Route alias consolidation & `html[lang]` sync** (Final UI Phase).
10. **MongoDB Atlas Phase 1.2B cleanup** (only after explicit per-group approval).
11. **Monitor `pillow` on PyPI** for `CVE-2026-137940` patched release.
12. **Confirm Render backend build path** before touching root `Dockerfile` `node:20-alpine → node:22-alpine`.
