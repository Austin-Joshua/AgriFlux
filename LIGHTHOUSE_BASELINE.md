# AgriFlux — Lighthouse Baseline Report (`LIGHTHOUSE_BASELINE.md`)

**Audit Date:** 2026-12-28  
**Tool:** `Frontend/scripts/lighthouse-audit.mjs` (Chromium 1255, local `vite preview --serve` at `http://127.0.0.1:4173`)  
**Targets:** Perf `>= 85`, A11y `>= 95`, Best Practices `>= 95`, SEO `>= 95`, Agentic `>= 100`.

## Public Routes Baseline (20 runs: 5 routes × 2 modes × 2 themes)

| Route | Mode | Theme | Perf | A11y | BP | SEO | Agentic | Console | DOM Issues |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| `/` | mobile | light | 96 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/about` | mobile | light | 98 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/login` | mobile | light | 98 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/register` | mobile | light | 99 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/forgot-password` | mobile | light | 97 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/` | desktop | light | 100 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/about` | desktop | light | 100 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/login` | desktop | light | 100 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/register` | desktop | light | 100 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/forgot-password` | desktop | light | 100 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/` | mobile | dark | 99 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/about` | mobile | dark | 99 | **95** | 100 | 100 | 100 | 0 | 0 |
| `/login` | mobile | dark | 99 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/register` | mobile | dark | 99 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/forgot-password` | mobile | dark | 99 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/` | desktop | dark | 100 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/about` | desktop | dark | 100 | **95** | 100 | 100 | 100 | 0 | 0 |
| `/login` | desktop | dark | 100 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/register` | desktop | dark | 100 | 100 | 100 | 100 | 100 | 0 | 0 |
| `/forgot-password` | desktop | dark | 100 | 100 | 100 | 100 | 100 | 0 | 0 |

## Baseline Finding
- **`/about` (mobile/dark & desktop/dark):** `color-contrast` failure on `section.af-panel > div.grid > div.af-tile > p.text-[10px]` (`--af-text-muted: #a9b2c1` on `--af-surface-contrast: #37465d`, ratio slightly below `4.5:1`).
- Authenticated route Lighthouse audits (`farmer`, `agronomist`, `admin`) were **not re-run with full Lighthouse JSON** in this local session (covered functionally by Playwright across 30 farmer + agronomist routes and 4 role acceptance tests — logged honestly as a remaining audit run to execute via `lighthouse-audit.mjs --group=farmer|agronomist|admin`).
