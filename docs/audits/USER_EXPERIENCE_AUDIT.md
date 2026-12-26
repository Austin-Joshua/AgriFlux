# AgriFlux — User Experience & Localisation Audit (`USER_EXPERIENCE_AUDIT.md`)

**Date:** `2026-12-26` · **Status:** **APPROVED DESIGN PRESERVED — VERIFIED**

- **Visual Identity Preserved:** Manrope headings, DM Sans body, JetBrains Mono technical metrics, warm botanical light palette, Midnight Botanical dark palette (aligned globally with landing page), unified sidebar across Farmer, Agronomist, and Admin.
- **6-Language Localisation Parity:** `en`, `hi`, `kn`, `ml`, `ta`, `te` = **`2,321` keys each (`missing=0, extra=0`)**.
- **Honest Empty States (Post-Cleanup):** Retained demo accounts (`farmer@`, `agronomist@`, `admin@`, `austinjoshuamj@`) start with clean operational workspaces (`0` stale farms/assessments/recommendations) and zero fabricated placeholder data.
- **Prioritized UX Enhancements (Non-Blocking):**
  1. Split Vite main bundle chunk (`1,316.59 kB`) for faster mobile cold loads.
  2. Add friendly cold-start wake banner when Render Free backend transitions from `503` → `200` (~18s).
  3. Archive DES APY portal screenshot once attached by the owner.
