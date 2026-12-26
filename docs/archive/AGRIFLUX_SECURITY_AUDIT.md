# AgriFlux — Security Audit (`AGRIFLUX_SECURITY_AUDIT.md`)

**Mode:** Read-only source inspection + `npm audit --omit=dev` (`2026-12-26`).

## Automated Dependency Audit (Verified Fresh)
- **Backend production (`npm audit --omit=dev`):** **`0` vulnerabilities** (`critical: 0, high: 0, moderate: 0, low: 0`).
- **Frontend production (`npm audit --omit=dev`):** **`0` vulnerabilities** (`critical: 0, high: 0, moderate: 0, low: 0`).

## Findings

| ID | Severity | Affected Area | Status & Evidence | Impact | Recommended Correction |
|---|---|---|---|---|---|
| **SEC-01** | Medium | `Backend/src/server.ts:82-83` | **Verified implemented:** `allowedOrigins` includes `https://citizenone.vercel.app` (unknown foreign ownership) and legacy `https://agriflux.vercel.app` (redundant with regex) | Unnecessary cross-origin allowlist surface | Verify ownership & remove unused origins in controlled PR |
| **SEC-02** | Medium | `Backend/ml/requirements-inference-onnx.txt:13` | **Verified implemented (mitigated):** `pillow==13.0.0` (`CVE-2026-137940`, no patched PyPI release yet) | Unreachable in AgriFlux (JPEG/PNG/WEBP only, `ImageMath` unused, RGB conversion) | Monitor PyPI and upgrade when patch ships |
| **SEC-03** | Medium | Render `GITHUB_MODEL_TOKEN` | **Verified missing (not configured locally):** Fine-grained read-only PAT not yet created for `Austin-Joshua/AgriFlux-Model-Assets` | Blocks private ONNX Release startup fetch on Render Free | Create fine-grained PAT (`Contents: Read-only` only) directly in Render secrets |
| **SEC-04** | Low | `Backend/src/config/env.ts:80` | **Verified implemented:** `ML_SERVICE_URL` defaults to `http://127.0.0.1:8001` if unset | Would silently target localhost if omitted in prod deploy | Explicitly require `ML_SERVICE_URL` in Render backend config |
| **SEC-05** | Informational | `Backend/src/controllers/iot.controller.ts` | **Verified implemented:** `issueActuatorCommand()` gates both REST & Socket.IO; `forceOverride` restricted to admin | Prevents farmer bypass of stale-telemetry interlock | Retain as non-negotiable invariant |
| **SEC-06** | Informational | `Backend/ml/scripts/fetch_model_release.py` | **Verified implemented:** HTTPS-only, cross-host `Authorization` stripping, draft rejection, streaming SHA-256 verification, atomic symlink switch, zero `.pt` fallback | Strong supply-chain protection for private model delivery | Retain as-is |
| **SEC-07** | Informational | `Backend/src/services/assistant.service.ts` | **Verified implemented:** Explicit provider selection (`gemini` vs `ollama`); backend-only `GEMINI_API_KEY`; no silent prod fallback to Ollama | Prevents secret leakage & silent quality downgrade | Retain + add automated prompt-injection regression tests |
