# AgriFlux — Unresolved Blockers (`UNRESOLVED_BLOCKERS.md`)

**Last Updated:** 2026-12-28  
**Note:** Security-sensitive remediation details and database migration commands are stored privately in `audit-private/` (git-ignored).

| # | Blocker / Gap | Category | Impact | Next Action |
|---|---|---|---|---|
| 1 | **Physical ESP32-to-pump relay hardware test** | Hardware | Physical IoT end-to-end flow is **not verified** | Complete physical bench/field test with real ESP32, DHT22, moisture probe, relay, and server root CA. |
| 2 | **Persisted satellite NDVI observation on production** | Prod Verification | Live read-only CDSE processing works; no saved observation exists in production Atlas yet | Trigger one authorized field NDVI run on staging/production and confirm read-after-restart persistence. |
| 3 | **Legacy Google-account password migration (`--apply`)** | Security Ops | Dry-run completed privately; write step intentionally held pending owner sign-off | Review private dry-run notes in `audit-private/` and explicitly approve `--apply` (will rotate affected sessions). |
| 4 | **Python Pillow advisory (`GHSA-rr9w-vmjp-9cg9`)** | Supply Chain | Blocked upstream — `13.0.0` is still the latest PyPI release (`first_patched_version: null`) | Mitigated at app layer (`ImageMath` unused, magic-byte checks). Upgrade once PyPI publishes a patched release and rerun ML tests. |
| 5 | **Yield dataset remaining-year headers & ML promotion** | ML Scientific | `1997-98` TN anchor verified with embedded `Rice`/`Whole Year` headers; `1998-99`–`2022-23` rely on the *Horizontal Year* export (`isMachineLearningValidated: false`) | Keep experimental until season-split DES exports and P10/P50/P90 intervals are added and validated. |
| 6 | **Interactive real Google Sign-In popup QA** | Human QA | Automated checks cannot complete real Google OAuth consent popups | Verify interactive Google Sign-In with real owner-admin and farmer accounts on production. |
| 7 | **Owner-admin Lighthouse & `/dashboard` mobile Perf** | QA / Perf | Farmer & agronomist mobile light/dark checks pass `A:100 BP:100 AG:100`; `/admin` requires owner credentials, and `/dashboard` mobile dark Perf measured `79` (vs `85` target) | Run owner-admin `/admin` Lighthouse manually with owner credentials and reduce `/dashboard` LCP/TBT further if targeting ≥85 across all runs. |

*Resolved since previous update:* legacy Atlas soil unique index dropped (partial indexes active), `OWNER_ADMIN_EMAIL` configured on Render, remote ONNX ML `/ready` verified live (`integrityVerified: true`), and native-speaker review of `hi`/`ta`/`te`/`kn`/`ml` safety-critical irrigation/recovery copy marked user-verified.
