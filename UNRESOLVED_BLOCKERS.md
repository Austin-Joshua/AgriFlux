# AgriFlux — Unresolved Blockers (`UNRESOLVED_BLOCKERS.md`)

**Last Updated:** 2026-12-28  
**Note:** Security-sensitive remediation details and database migration commands are stored privately in `audit-private/` (git-ignored).

| # | Blocker / Gap | Category | Impact | Next Action |
|---|---|---|---|---|
| 1 | **Physical ESP32-to-pump relay hardware test** | Hardware | Physical IoT end-to-end flow is **not verified** | Complete physical bench/field test with real ESP32, DHT22, moisture probe, relay, and server root CA. |
| 2 | **Soil observation unique index migration on production DB** | Database | New partial unique indexes require dropping the legacy index in a planned window | Review migration & rollback plan in `audit-private/` before running on production. |
| 3 | **Render `OWNER_ADMIN_EMAIL` configuration** | Deployment | Required before merging Phase 1 so the single owner retains admin access | Set `OWNER_ADMIN_EMAIL` in Render backend environment variables **before** merging Phase 1 PR. |
| 4 | **Remote ML ONNX service post-deploy check** | External Infra | Deployed ONNX `/ready` and cold-start inference need confirmation from an external host | Verify `/ready` (`200`, integrity verified, model version present) and one authenticated disease check post-deploy. |
| 5 | **Persisted satellite NDVI check on deployed backend** | Prod Verification | Live read-only CDSE processing works locally; deployed persistence needs verification | Confirm CDSE env vars on Render and trigger one authorized field NDVI run. |
| 6 | **Legacy Google-account password migration (dry-run review)** | Security Ops | Needs dry-run audit against production before any write action | Run `fix-legacy-google-passwords.ts` in default dry-run mode first and review output privately. |
| 7 | **Python image dependency advisory** | Supply Chain | Tracked via GitHub Dependabot; mitigated at application layer | Upgrade once an upstream patched release is published and rerun ML tests. |
| 8 | **Yield dataset crop/season source proof** | ML Scientific | Candidate model stays experimental until portal filter headers are archived | Archive an official DES export or screenshot showing State, Crop, and Season filters. |
| 9 | **Interactive Google Sign-In & native Indic language review** | Human QA | Real Google popup flow and safety-critical phrasing in `hi/ta/te/kn/ml` need human review | Test Google Sign-In with real accounts and obtain native-speaker review of pump/recovery copy. |
| 10 | **Authenticated Lighthouse suite & full phase audit** | QA | Public pages audited; signed-in route Lighthouse scores pending in Phase 7 | Run authenticated mobile/desktop light/dark audits during Phase 7. |
