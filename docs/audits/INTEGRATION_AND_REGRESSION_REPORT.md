# AgriFlux — Integration & Regression Report (`INTEGRATION_AND_REGRESSION_REPORT.md`)

**Date:** `2026-12-26` · Local checks executed against the current working tree (zero source edits since last passing runs):

| Suite | Command | Status | Result |
|---|---|---|---|
| **Backend Lint** | `cd Backend && npm run lint` (`--max-warnings 0`) | **PASS** | `0` errors, `0` warnings |
| **Backend Build** | `cd Backend && npm run build` (`tsc`) | **PASS** | Exit `0` |
| **Backend Tests** | `cd Backend && npm test` | **PASS** | **`34/34` suites, `233/233` passed (`100.0%`)** |
| **Frontend Lint** | `cd Frontend && npm run lint` | **PASS** | `0` errors, `0` warnings |
| **Frontend Build** | `cd Frontend && npm run build` | **PASS** | `2,660` modules (`14.05s`) |
| **6-Locale Parity** | Python flatten diff | **PASS** | **`2,321` keys × 6 (`missing=0, extra=0`)** |
| **Python Compile** | `compileall` | **PASS** | Exit `0` |
| **Python ML Tests** | `pytest Backend/ml/tests -v` | **PASS** | **`104 passed, 0 failed, 2 warnings` (`125.42s`)** |
| **Local `onnxruntime` Parity** | `Backend/ml/.venv` | **BLOCKED** | `onnxruntime` not installed in training venv (runs in Render `Dockerfile.onnx`) |
| **Ruff** | `Backend/ml/.venv` | **NOT INSTALLED** | Skipped (no extra package installed) |
