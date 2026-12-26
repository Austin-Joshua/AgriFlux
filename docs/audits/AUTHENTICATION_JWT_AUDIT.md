# AgriFlux — Authentication & JWT Audit (`AUTHENTICATION_JWT_AUDIT.md`)

**Date:** `2026-12-26` · **Status:** **VERIFIED & PASSED**

## Flows Audited
1. **Local Login / Register (`Backend/src/controllers/auth.controller.ts`):**
   - Emails normalized via `toLowerCase().trim()`.
   - Server enforces `role = 'farmer'` on self-registration (no privilege escalation).
   - Unique MongoDB index `email_1` (`unique: true, sparse: true`) active alongside `phone_1` (`unique: true`) and `googleId_1` (`sparse: true`).
2. **Google Sign-In (PRESERVED):**
   - Frontend: `Login.tsx` & `Register.tsx` → `AuthContext.tsx` (`loginWithProvider('google', ...)`) → `signInWithPopup(auth, googleProvider)` → `POST /api/auth/social-login`.
   - Backend: `adminAuth.verifyIdToken(idToken)` → rejects unverified Google emails → matches **strictly** on verified email → links `googleId` to existing user → signs HS256 JWT with trusted server-side `user.id` and `user.role`.
   - `@react-oauth/google` (`^0.13.4`) retained in `Frontend/package.json`.
3. **Production Account Allowlist (`4` accounts, `0` duplicates):**
   - `farmer@agriflux.com` → `farmer`
   - `agronomist@agriflux.com` → `agronomist`
   - `admin@agriflux.com` → `admin`
   - `austinjoshuamj@gmail.com` → **`admin`** (`googleLinked=true`)

## Not Tested Live (Read-Only Rule)
- Interactive password/Google popup login against production was not executed synthetically (no passwords stored or handled here).
