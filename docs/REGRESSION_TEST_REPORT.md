# AgriFlux — Regression & Verification Report (`REGRESSION_TEST_REPORT.md`)

Executed locally **after** dead-code cleanup (9 removed files) and `.gitignore` hardening on `main` (`HEAD=13786668`).

## Local Automated Verification Summary

| Stack | Command | Result | Details |
|---|---|---|---|
| **Backend Lint** | `npm run lint` (`eslint . --max-warnings 0`) | **PASS** | Exit code `0`, `0` errors, `0` warnings |
| **Backend Build** | `npm run build` (`tsc`) | **PASS** | Exit code `0` |
| **Backend Tests** | `npm test` (`ts-node src/tests/runAllTests.ts`) | **PASS** | **`34/34` suites, `233/233` passed, `0` failed (`100.0%`)** |
| **Frontend Lint** | `npm run lint` (`eslint .`) | **PASS** | Exit code `0`, `0` errors, `0` warnings |
| **Frontend Build** | `npm run build` (`tsc && vite build`) | **PASS** | Exit code `0`, `2,660` modules transformed (`14.05s`) |
| **6-Locale Parity** | Python flatten key diff (`Frontend/src/i18n/locales/*.json`) | **PASS** | `en`, `hi`, `kn`, `ml`, `ta`, `te` = **`2,321` keys each (`missing=0, extra=0`)** |
| **Python ML Tests** | `pytest Backend/ml/tests -v` | **PASS** | **`104 passed, 0 failed, 2 warnings` (`125.42s`)** |

## Known Non-Blocking Warnings

- Vite build chunk warning: `index-*.js` (`1,316.59 kB` minified / `316.85 kB` gzip) — standard code-splitting optimization candidate, not a regression.
- Pytest warnings (`2`): `StarletteDeprecationWarning` (`httpx2` notice in `TestClient`) and expected `DecompressionBombWarning` inside `test_rejects_image_bomb`.

## Live Production Status (Unchanged — No Deploy Performed)

- **Disease ML Service (`https://agriflux-ml.onrender.com`):** Remains live on ONNX CPU (`efficientnet_b0-paddy-v1`); previously verified `/health` `200`, `/ready` `200 (integrityVerified: true)`, unauth `POST /predict/disease` `401`.
- **Yield Candidate API:** Remains **DISABLED**.
- **No commits, pushes, deploys, or production DB writes were performed.**
