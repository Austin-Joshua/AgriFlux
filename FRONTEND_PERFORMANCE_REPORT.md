# AgriFlux — Frontend Performance Report (`FRONTEND_PERFORMANCE_REPORT.md`)

**Audit Date:** 2026-12-28  
**Build Tool:** `tsc && vite build` (`2.63s`, Vite `8.4.6` / Rolldown).

## Key Bundle Sizes (Measured 2026-12-28)
| Chunk | Raw Size | Gzip Size |
|---|---:|---:|
| `index.html` | 2.43 kB | 0.88 kB |
| `vendor--DeEyNt5.css` | 28.89 kB | 8.83 kB |
| `index-C8HiK3XS.css` | 145.96 kB | 24.99 kB |
| `index-BT_ypWzj.js` | 312.86 kB | 95.83 kB |
| `vendor-unbAQDWm.js` | 800.12 kB | 253.94 kB |
| `vendor-recharts-CLtbFAYb.js` | 299.41 kB | 64.04 kB |
| `vendor-firebase-gYnYgOj1.js` | 72.82 kB | 21.45 kB |
| `vendor-lucide-DN9wZYLU.js` | 27.01 kB | 8.92 kB |
| Largest route chunk (`FarmManagement`) | 63.58 kB | 18.23 kB |
| Largest locale chunk (`ta`) | 254.23 kB | 52.07 kB |

## Lighthouse Performance Metrics (Public Routes)
- **Desktop (`light` & `dark`):** **`100/100`** on all 5 routes.
- **Mobile (`light`):** `96–99/100`.
- **Mobile (`dark`):** `99–100/100` (TBT `90–140 ms`).
- **Expected non-actionable notice:** `valid-source-maps` (`sourcemap: false` in production builds is intentional to avoid leaking original source code).

## Optimization Opportunities
- `vendor-unbAQDWm.js` (`800 kB` raw / `254 kB` gzip) could be further split by library if future mobile LCP regresses.
- Oversized page components (`Dashboard.tsx` 1,639 lines, `FarmManagement.tsx` 1,538, `Settings.tsx` 1,417, `AgronomistDashboard.tsx` 1,290, `LiveMarket.tsx` 1,205) remain candidates for incremental modularization.
