# AgriFlux — Production MongoDB Cleanup & Account Consolidation Report

**Database:** `agriflux` (MongoDB Atlas via existing `Backend/.env`; zero credentials displayed)  
**Execution Date:** `2026-12-26`  
**Method:** Single atomic MongoDB multi-document transaction with explicit `_id` / owner allowlists (zero unrestricted `deleteMany({})`, zero collection drops, zero code edits, zero commits/pushes/deploys).

## 1. Pre-Execution Backup Verification

Backup directory (outside repository): `scratch/mongo-backup-2026-12-26/`  
All 9 non-empty collection exports verified against `manifest.json` (`shaMatch=true` & `liveCount === backupCount`):

| Collection | Count | SHA-256 | Verified |
|---|---:|---|---|
| `users` | 8 | `7af263fc3cc5dc8a142f6e799119747b0d1e231390770af15c5a37ed814c34e8` | YES |
| `blockchainblocks` | 6 | `9d26333a6e97e361004d5b1646921841ad32dd54a3694cca566a904d6ac488f6` | YES |
| `consultations` | 2 | `ab1d1bb52934aa94a5c653cf9eba3dbdd1d326787898b4bb4dc9d1bb24b95f50` | YES |
| `diseaseassessments` | 5 | `dd3a41e9ff720c501f6f74e8962fe6479a4c9b346cd74876e46a37e7994b7a19` | YES |
| `farms` | 1 | `ec844b533fa3bafc5a04942cb1ff5c2621944ab24844a87af16a58428476f871` | YES |
| `fieldrecommendations` | 100 | `1542670c451fadf87dddd0e85e7ca87652b0c27183c7aab831f336dee777cb68` | YES |
| `fields` | 1 | `7570ab6b7f3fba4658dd82dd535a52e0d88b05f244dfe61da35e5df87170207c` | YES |
| `marketprices` | 397 | `73326f3d18f2d5266345e92a29be82a34713774923157f3a85f121ac786341c6` | YES |
| `satelliteobservations` | 1 | `5e1b74a932ad3866d61a73f5c851cea4516e181601cf28b31fe988c45f9263cf` | YES |

Additional orphan quarantine EJSON backup: `quarantined_orphan_fieldrecommendations.ejson.json`  
SHA-256: `db0a5310e3aa94bd8930ad1a1220ce2d9863134bf1d848232e7ef0f028db0601`

## 2. Retained Account Allowlist (Exact 4 Accounts)

| MongoDB `_id` | Normalized Email | Final Role | `googleId` Linked | Action |
|---|---|---|---|---|
| `69ce20eb43bf6a99dded42df` | `farmer@agriflux.com` | `farmer` | `false` | Retained |
| `69ce20ee43bf6a99dded42e3` | `agronomist@agriflux.com` | `agronomist` | `false` | Retained |
| `69ce20ef43bf6a99dded42e6` | `admin@agriflux.com` | `admin` | `false` | Retained |
| `6ad501dece4ae4b0d04e21c4` | `austinjoshuamj@gmail.com` | **`admin`** | **`true`** | Retained & promoted (`farmer → admin`) |

- Duplicate normalized emails: **`0`**.
- Existing unique index verified on `users`: `email_1` (`unique: true, sparse: true`), `phone_1` (`unique: true`), `googleId_1` (`sparse: true`).

## 3. Deleted Non-Demo Accounts (Exact 4 Accounts)

- `69ce4ddbc1d9a651ddd65b6f` (`yuvashree20t@gmail.com`)
- `69d0c7b18a67b9ef9afa6877` (`yuvashreet20@gmail.com`)
- `69d129680f36a702d07ce9a7` (`yuvashree26t@gmail.com`)
- `69d13485e316f009f9d468e4` (`austinjoshuam@gmail.com`)

## 4. Before & After Collection Counts

*(All 21 other application collections remain empty at `0`.)*

| Collection | Before | Deleted | Quarantined | After | Status |
|---|---:|---:|---:|---:|---|
| `users` | 8 | 4 | 0 | **4** | Exact allowlist retained |
| `consultations` | 2 | 2 | 0 | **0** | Clean |
| `diseaseassessments` | 5 | 5 | 0 | **0** | Clean |
| `farms` | 1 | 1 | 0 | **0** | Clean |
| `fields` | 1 | 1 | 0 | **0** | Clean |
| `satelliteobservations` | 1 | 1 | 0 | **0** | Clean |
| `fieldrecommendations` | 100 | 97 | 3 | **0** | Clean (active) |
| `quarantined_fieldrecommendations` | 0 | 0 | +3 | **3** | Recoverable quarantine |
| `marketprices` | 397 | 0 | 0 | **397** | Preserved untouched |
| `blockchainblocks` | 6 | 0 | 0 | **6** | Preserved untouched |

## 5. Quarantined Orphan Recommendations (3 Documents)

Moved from `fieldrecommendations` → `quarantined_fieldrecommendations` (full original BSON preserved in `originalDocument` + EJSON file above):

| Original `_id` | `recommendationId` | `originalUserId` | `originalFieldId` | Reason |
|---|---|---|---|---|
| `6ad2527c414a4f808e5d8d86` | `rec_5d4f1730-f37` | `11111111-1111-4111-8111-111111111111` | `field-01` | Orphan synthetic UUID matching no user |
| `6ad2527b414a4f808e5d8d7e` | `rec_0526002c-aa6` | `11111111-1111-4111-8111-111111111111` | `field-01` | Orphan synthetic UUID matching no user |
| `6ad24d95d56bdff04ba8a1b1` | `rec_92c78055-ac0` | `11111111-1111-4111-8111-111111111111` | `field-01` | Orphan synthetic UUID matching no user |

## 6. Blockchain Integrity Verification

- `blockchainblocks` count: `6` (indices `0..5`).
- Hash-chain link verification (`blocks[i].previousHash === blocks[i-1].hash`): **`linkChainValid=true`**.

## 7. Authentication Identity Consolidation Audit

Verified directly in [`Backend/src/controllers/auth.controller.ts`](../Backend/src/controllers/auth.controller.ts) (no source edits made):
- **`POST /api/auth/register`:** Normalizes email (`email.toLowerCase().trim()`), enforces server-side `role = 'farmer'`, rejects duplicates, backed by unique DB index `email_1`.
- **`POST /api/auth/social-login`:** Verifies Firebase ID token (`adminAuth.verifyIdToken(idToken)`), rejects unverified Google emails, normalizes `googleEmail`, matches **strictly** on verified `email` (never untrusted phone or client role), links `googleId` to the existing user document (`austinjoshuamj@gmail.com` already has `googleLinked=true`), and signs JWT using the canonical server-side `user.id` and `user.role` (`admin`).
- **Live login execution:** Not invoked synthetically to avoid creating login/audit side-effects or handling passwords in chat. Confirm interactively via the app UI with your existing credentials.

## 8. Skipped / Notes
- Zero application code modified; zero Git commits, pushes, or deployments performed.
- No passwords, tokens, API keys, or connection strings recorded.
