# AgriFlux — Lighthouse Final Report (`LIGHTHOUSE_FINAL_REPORT.md`)

**Audit Date:** 2026-12-28  
**Branch:** `fix/smoke-review-socket-soil-errors` (with local Sprint fixes)

## Fix Applied
- `Frontend/src/styles/dashboard.css`: Updated dark-mode `--af-text-muted` from `#a9b2c1` → `#c2cbda`, raising contrast inside `.af-tile` (`#37465d`) safely above WCAG AA (`4.5:1`).

## Before / After Comparison (`/about`, dark theme)

| Route | Mode | Theme | Before (Perf / A11y / BP / SEO / AG) | After (Perf / A11y / BP / SEO / AG) |
|---|---|---|---:|---:|
| `/about` | mobile | dark | `99 / 95 / 100 / 100 / 100` | **`100 / 100 / 100 / 100 / 100`** |
| `/about` | desktop | dark | `100 / 95 / 100 / 100 / 100` | **`100 / 100 / 100 / 100 / 100`** |

## All Public Routes Final Summary
- **Light (`mobile`):** Perf `96–99`, A11y **`100`**, BP **`100`**, SEO **`100`**, Agentic **`100`**, DOM issues **`0`**, Console errors **`0`**.
- **Light (`desktop`):** **`100 / 100 / 100 / 100 / 100`** on all 5 public routes, DOM issues **`0`**, Console errors **`0`**.
- **Dark (`mobile`):** Perf `99–100`, A11y **`100`**, BP **`100`**, SEO **`100`**, Agentic **`100`**, DOM issues **`0`**, Console errors **`0`**.
- **Dark (`desktop`):** **`100 / 100 / 100 / 100 / 100`** on all 5 public routes, DOM issues **`0`**, Console errors **`0`**.

## CI Workflow Added
- Added `.github/workflows/lighthouse.yml` (`workflow_dispatch` manual trigger only, `permissions: contents: read`), running public-route Lighthouse audits against `vite preview` and uploading `lighthouse-public-reports` artifacts for 14 days without making normal PR CI flaky.
