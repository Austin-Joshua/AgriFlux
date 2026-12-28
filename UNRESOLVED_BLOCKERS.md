# AgriFlux — Unresolved Blockers (`UNRESOLVED_BLOCKERS.md`)

**Audit Date:** 2026-12-28

| # | Blocker / Gap | Category | Impact | Exact Next Action |
|---|---|---|---|---|
| 1 | **Physical ESP32-to-pump relay hardware demo** | Hardware | Real-world IoT end-to-end claim remains **UNTESTED** | Follow `FINAL_DEMONSTRATION_CHECKLIST.md` with physical ESP32, DHT22, capacitive moisture probe, relay, and `ROOT_CA` PEM. |
| 2 | **Open PRs `#5` and `#6` overlap on 4 soil files** | Release / Git | Cannot deploy fixes until merged & reconciled | Merge PR `#5` first (or close/rebase), reconcile soil files with PR `#6`, and drop legacy non-partial `soilobservations` unique index once on Atlas. |
| 3 | **Live Render ML ONNX service unreachable from local audit** | External Infra | Post-deploy ONNX cold-start & `/ready` not re-verified this session | After deploy, run `curl https://<ml-host>/ready` and one authenticated `/predict/disease` check. |
| 4 | **Atlas `satelliteobservations` has `0` rows** | Prod Verification | Live CDSE NDVI works locally (`1,923ms`), but Render → Atlas persistence not yet observed | Verify CDSE env vars on Render; trigger `POST /api/environmental/satellite/ndvi/process` for `Austin Farm`. |
| 5 | **Legacy Google password migration not yet run on prod** | Security Ops | Any pre-PR-#5 Google-created Atlas user could retain old derived password hash | Run `npx ts-node Backend/src/scripts/fix-legacy-google-passwords.ts` (dry-run) against prod before deciding on `--apply`. |
| 6 | **`pillow==13.0.0` CVE-2026-137940 (2 moderate Dependabot alerts)** | Supply Chain | Open GitHub alerts (mitigated: `ImageMath` unused, JPEG/PNG/WEBP RGB only) | Upgrade `pillow` in `requirements-inference*.txt` once PyPI publishes a patched version. |
| 7 | **DES APY raw `.xls` lacks embedded Crop/Season headers** | ML Scientific | Yield dataset is **Conditionally Ready** (`user_confirmed`) | Archive a DES portal export or screenshot clearly showing `Tamil Nadu / Rice / Whole Year`. |
| 8 | **Interactive Google Sign-In popup & native Indic UX review** | Human QA | Real Google account flow & safety phrasing in `hi/ta/te/kn/ml` unreviewed by native speakers | Run live Google Sign-In check + native-speaker review of pump safety & recovery codes. |
| 9 | **Authenticated Lighthouse JSON suite** | QA | Public Lighthouse verified `100/100` A11y/BP/SEO/AG; authenticated routes checked functionally via Playwright only | Run `lighthouse-audit.mjs --group=farmer|agronomist|admin` against staging/test accounts. |
| 10 | **5 excluded local ML/scratch files uncommitted** | Workspace Hygiene | Kept untouched per directive | Move to an ML experiment branch or remove `download_dataset.py` when ready. |
