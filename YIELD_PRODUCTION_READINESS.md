# AgriFlux — Yield Production Readiness (`YIELD_PRODUCTION_READINESS.md`)

**Audit Date:** 2026-12-28  
**Verdict:** **EXPERIMENTAL — NOT PROMOTED TO PRODUCTION**

## Rationale
1. **Unverified raw XLS headers:** Crop (`Rice`) and Season (`Whole Year`) are `user_confirmed` rather than embedded inside the raw DES HTML-exported `.xls`.
2. **District-level only:** Trained on district-year averages (`38` Tamil Nadu districts), NOT farm/field-level ground truth, and ignores irrigation water availability, cultivar, soil fertility, and multi-season rice calendar.
3. **Production separation preserved:** `POST /api/ai/predict-yield` in `Backend/src/services/ai.service.ts` continues to return the transparent empirical nutrient/weather estimator explicitly flagged `isMachineLearningValidated: false` with full limitations copy.
4. **Before promoting `tn-rice-yield-v1`:**
   - Archive an official DES portal export/screenshot showing filter headers (`Tamil Nadu`, `Rice`, `Whole Year`).
   - Consider season-split (Kuruvai/Samba/Navarai) modeling with canal/rainfall phenology windows.
   - Optionally benchmark `xgboost` alongside `RandomForestRegressor`.
   - Expose district-level candidate predictions clearly as **district-average historical ML projections** with prediction intervals (`±0.55 t/ha` test RMSE scale), never as guaranteed field yields.
