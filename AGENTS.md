# AgriFlux — Agent & Engineering Rules (`AGENTS.md`)

**Project:** AgriFlux  
**HARMONIA27 Product:** AGRIWISE — AI-powered Climate-Smart Crop Intelligence and Decision Support System for Smallholder Farmers  
**Primary Track:** Roots to Futures  
**Authoritative Branch:** `main` (backup tags: `backup/pre-harmonia27-main`, `pre-quantex-2026`)

## Non-Negotiable Rules
1. **No Fake Intelligence:** Never return mock/random values as real sensor readings, ML predictions, satellite NDVI, market prices, or AI confidence scores.
2. **Backend-Only Secrets:** Never expose `GEMINI_API_KEY`, `MONGODB_URI`, `JWT_SECRET`, or device credentials to frontend code, logs, or API responses. Never commit `.env` files.
3. **Strict Authorization:** Every farm, field, device, actuator, telemetry, and conversation endpoint/tool must verify JWT identity and ownership (`ownerId` / `canUserAccessField()`).
4. **Actuator Safety:** Both REST and WebSocket pump commands must flow through `issueActuatorCommand()` in `Backend/src/controllers/iot.controller.ts`. Farmers must never bypass the stale-telemetry safety interlock (`forceOverride` is admin-only). Never claim a pump is active before hardware acknowledgement.
5. **No Silent Production Fallbacks:** Production must fail fast on invalid config via `validateProductionSecurity()`. Gemini failures must never silently fall back to Ollama.
6. **Git Discipline:** Work on `main` unless instructed otherwise. Never commit, push, deploy, or delete remote branches without explicit approval.
7. **Verification Standard:** Never claim completion without running:
   - `Backend`: `npm run lint`, `npm run build`, `npm test`
   - `Frontend`: `npm run lint`, `npm run build`
   Clearly distinguish **live** tests from **mocked** tests and **blocked** checks.
8. **Preserve Existing Strengths:** Extend existing services (`FieldIntelligenceService`, `assistant.service.ts`, `iot-domain.service.ts`, `environmental-registry.ts`, `BlockchainService`) rather than rewriting from scratch.
