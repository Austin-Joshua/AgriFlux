# AgriFlux — Reliability & Observability Audit (`AGRIFLUX_RELIABILITY_AUDIT.md`)

**Mode:** Read-only source inspection (`2026-12-26`).

| ID | Severity | Affected Area | Status & Evidence | Impact | Recommendation (Free-Tier Compatible) |
|---|---|---|---|---|---|
| **REL-01** | Medium | `agriflux-ml` (Render Free) | **Planned / Not deployed:** Free tier sleeps after 15 min idle; cold start includes private GitHub Release download + SHA-256 verify + ONNX load | First inference after sleep may approach proxy timeout | Live-test cold start once deployed; keep `ML_SERVICE_TIMEOUT_MS=90000` + honest `504`/`503` UI retry |
| **REL-02** | Medium | Open-Meteo historical weather | **Partially implemented:** `37/38` base caches valid (`351,352` rows, `0` nulls/dups); `Virudhunagar` blocked by rolling 24h day quota | Blocks final `38/38` join & yield training | Complete `Virudhunagar` after `2026-12-26 ~20:20:03 IST` |
| **REL-03** | Low | `Backend/src/server.ts` | **Verified implemented:** `helmet`, `hpp`, `rateLimit`, `trust proxy`, `GET /health` with MongoDB + versioned blockchain status | Good baseline protection & liveness reporting | Add request correlation ID middleware for easier debugging |
| **REL-04** | Low | MongoDB Atlas cleanup (Phase 1.2B) | **Blocked pending approval:** Test/personal accounts await per-group approval before cleanup | Cluttered non-demo records | Execute only after explicit per-group user sign-off |
| **REL-05** | Informational | `Backend/src/services/scheduler.worker.ts` | **Verified implemented:** Persistent lease recovery + bounded exponential backoff + deterministic `dedupeKey` upsert (Suite 34 verified) | Resilient across restarts | Monitor failed-job counts via admin `/health` |
