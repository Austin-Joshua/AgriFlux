# AgriFlux — Farmer Design System Audit

**Audit Baseline HEAD:** `df3f65d644d4f57afc30cddbc4f40b30ab9d5d65`  
**Theme Source of Truth:** `Frontend/src/context/ThemeContext.tsx` (toggles `.dark` class on `<html>`; zero duplicate theme state).

## Root Causes of Visual Inconsistency

1. **Legacy Global Classes (`Frontend/src/index.css`):**
   - `.card`, `.card-clickable`, `.card-executive`, `.glass-card`, `.glass-card-sm`, `.glass-panel`, `.glass-input`, `.input-field`, `.label`, `.btn-primary`, `.btn-outline`, `.page-header`, `.section-header` still default to `rgba(255, 255, 255, 0.9)` in light mode and blue-gray `rgba(18, 25, 38, 0.8)` in dark mode.
   - Because `.af-farmer-shell` in `dashboard.css` previously only styled `.af-panel*` classes, **legacy Farmer pages still rendered stark white light cards and cool blue-gray dark cards.**
2. **Hardcoded Utility Counts (Pre-Phase 05.2 Migration):**
   - Total `bg-white` occurrences across Farmer pages: **70** (highest: `FarmOperations.tsx` 15, `SoilAdvisor.tsx` 12, `Finance.tsx` 10, `Marketplace.tsx` 9, `EquipmentRental.tsx` 6, `BookConsultation.tsx` 6, `LandIntelligence.tsx` 5).
   - Total `dark:bg-gray-{700,800,900}` occurrences across Farmer pages: **124** (highest: `Marketplace.tsx` 22, `EquipmentRental.tsx` 18, `FarmOperations.tsx` 17, `SoilAdvisor.tsx` 16, `Finance.tsx` 10, `Settings.tsx` 10).
3. **Inconsistent Chart Palettes:**
   - Legacy pages use generic `#16a34a`, blue, or indigo tones rather than the approved AgriFlux botanical / Midnight Botanical palette (`#8BAF63`, `#B8D0A5`, `#C58A62`, `#6FA69A`, `#477A46`, `#244B32`).
4. **Shared Component Scope:**
   - `Layout.tsx` already applies `.af-farmer-shell` **only when `user?.role === 'farmer'`**, ensuring Admin and Agronomist dashboards, Landing Page, and Auth pages remain 100% isolated from Farmer shell overrides.

## Semantic Token Mapping Applied (Phase 05.2)

| Surface Role | Light Mode Token | Dark Mode (Midnight Botanical) |
|---|---|---|
| Main canvas | `#F3EBDD` (warm ivory) | `#171B19` (charcoal) |
| Primary card / `.card` / `.glass-card` | `#FAF8F1` (warm cream) | `#222A25` (graphite) |
| Secondary section / `.af-panel-secondary` | `#EEF1E7` (soft green-tinted neutral) | `#1E2521` (deep charcoal-slate) |
| Botanical neutral / `.af-panel-botanical` | `#E9EFE4` | `#252E28` |
| Elevated surface / `.af-tile` / active | `#E8DECB` | `#303A32` |
| Contrast chart panel | `#F4ECDE` | `#28312B` |
| Borders | `#D9CBB5` / `rgba(36, 75, 50, 0.14)` | `rgba(243, 235, 221, 0.10–0.22)` |
| Headings / primary text | `#20372A` | `#F3EBDD` |
| Secondary text | `#566658` / `#657466` | `#C1B9A8` |
| Muted text | `#657466` | `#9D9D90` |
| Brand / actions / sage | `#244B32` / `#477A46` / `#8BAF63` / `#B8D0A5` | `#8BAF63` / `#B8D0A5` |
| Category accents | Copper `#B46E45`, Teal `#3F7E74` | Copper `#C58A62`, Teal `#6FA69A` |

## Migration Strategy

- Scoped CSS overrides in `Frontend/src/styles/dashboard.css` migrate `.card`, `.card-clickable`, `.card-executive`, `.glass-card`, `.glass-card-sm`, `.glass-panel`, `.glass-input`, `.input-field`, `.label`, `.btn-primary`, `.btn-outline`, `.page-header`, `.section-header`, `.badge-green`, and stray `.bg-white` / `.bg-gray-50` / `.bg-gray-100` / `.dark:bg-gray-700/800/900` inside `.af-farmer-shell` **without affecting Admin, Agronomist, Landing, or Auth routes**.
- Explicit semantic JSX refactors are applied across the 8 targeted Farmer pages in Phase E.
