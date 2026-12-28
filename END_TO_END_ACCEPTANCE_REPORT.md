# AgriFlux — End-to-End Acceptance Report (`END_TO_END_ACCEPTANCE_REPORT.md`)

**Audit Date:** 2026-12-28  
**Environment:** Isolated local `MongoMemoryServer` (`:5001`) + Vite production preview (`:4173`) — **zero production data modified**.

## Role-Based Acceptance Matrix

| Role | Workflow | Expected Behavior | Actual Behavior | Result | Evidence |
|---|---|---|---|---|---|
| **Public** | Landing & `/about` | Renders branding, valid `h1`, zero console/DOM errors | Title contains `AgriFlux`; `/about` H1 rendered; 20/20 Lighthouse runs `0` console & `0` DOM issues | **PASS** | `accept_playwright.mjs`, `LIGHTHOUSE_FINAL_REPORT.md` |
| **Public** | Observability probes | `/ready` returns `200` with `X-Request-Id` | `200 { ready: true, database: "connected" }`, echoed `audit-corr-123` | **PASS** | `accept_playwright.mjs` |
| **Farmer** | Login & role landing | Redirects to `/dashboard`, zero page errors | Redirected to `/dashboard`, `pageErrors: 0` | **PASS** | `accept_playwright.mjs` |
| **Farmer** | RBAC: `/admin`, `/agronomist`, `/api/blockchain/verify` | Inline `Workspace Restricted` on UI; `403` on API | `blockedAdmin: true`, `blockedAgro: true`, `/api/blockchain/verify` returned **`403`** | **PASS** | `accept_playwright.mjs` |
| **Farmer** | Single-field `/irrigation` + live reload | Auto-selects sole field, `STOP PUMP` enabled, `Live Connected` survives `page.reload()` without `localStorage` JWT | `stopEnabled: true`, `liveBadge: 1`, `liveAfterReload: 1`, `socketTokenStatus: 200`, `localStorage['agriflux-token']: null` | **PASS** | `accept_playwright.mjs` & `verify_5001_playwright.mjs` |
| **Farmer (2 fields)** | Multi-field `/irrigation` | `STOP PUMP` disabled with clear hint beside button | `stopDisabled: true`, hint `"Choose a field to control its pump."` rendered | **PASS** | `verify_5001_playwright.mjs` |
| **Farmer** | 18 farmer routes + booking + pump STOP + logout | Zero HTTP 4xx/5xx, zero ErrorBoundary crashes | 18/18 routes clean; booking `201`; pump STOP `202 pending_acknowledgement`; logout `200` → `/login` | **PASS** | Earlier smoke run (PR #5 / `7aa57b78`) |
| **Agronomist** | Login & RBAC `/admin` | Lands on `/agronomist`; `/admin` shows `Workspace Restricted` | `loginUrl: /agronomist`, `blockedAdmin: true`, `pageErrors: 0` | **PASS** | `accept_playwright.mjs` |
| **Agronomist** | Endorse recommendation | Saves real DB reviewer name (NOT `"Specialist Agronomist"`) | HTTP `200`, saved `reviewerName: "Dr. Accept Agronomist"` | **PASS** | `accept_playwright.mjs` (run 1) + Suite 48 |
| **Agronomist** | 12 agronomist routes + yield + logout | Zero HTTP 4xx/5xx, yield returns honest empirical estimate | 12/12 routes clean; `/yield` `200` (`4631`, empirical disclaimer); logout `200` → `/login` | **PASS** | Earlier smoke run |
| **Owner Admin** | Login, `/admin?tab=users`, `/api/blockchain/verify`, `/api/auth/users` | Lands on `/admin`, sees users, APIs return `200` | `loginUrl: /admin`, `blockchainVerifyStatus: 200`, `usersApiStatus: 200`, `seesUsers: true`, `pageErrors: 0` | **PASS** | `accept_playwright.mjs` |
| **Physical Hardware** | ESP32 → telemetry → relay switch → ACK | Real sensor data & physical pump relay switching | **NOT TESTED** — requires physical ESP32 + relay + ROOT_CA setup | **UNTESTED (Human Demo)** | See `FINAL_DEMONSTRATION_CHECKLIST.md` |
