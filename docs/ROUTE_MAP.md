# AgriFlux — Frontend Route Map (`ROUTE_MAP.md`)

Authoritative source: [`Frontend/src/App.tsx`](../Frontend/src/App.tsx)

## Public & Authentication Routes

| Path | Component | Access | Notes |
|---|---|---|---|
| `/` | `LandingPage` | Public | Editorial landing page (dark mode + 6 languages) |
| `/home` | `LandingPage` | Public | Alias for `/` |
| `/login` | `Login` (`AuthLayout`) | Public | Email/phone + password, Google, OTP |
| `/register` | `Register` (`AuthLayout`) | Public | Account creation |
| `/forgot-password` | `ForgotPassword` (`AuthLayout`) | Public | OTP password reset |
| `/app` | `HomeRedirect` | Auth-aware | Redirects by role (`/admin`, `/agronomist`, `/dashboard`, or `/login`) |
| `/404` | `NotFoundPage` | Public | Not-found fallback |
| `*` | `Navigate → /404` | Public | Catch-all |

## Protected Shared Routes

| Path | Component | Allowed Roles |
|---|---|---|
| `/onboarding` | `Onboarding` | Any authenticated |
| `/settings` | `Settings` | Any authenticated (includes Admin role management for `admin`) |
| `/about` | `About` | Any authenticated |
| `/knowledge` | `KnowledgeCentre` | `farmer`, `agronomist`, `admin` |
| `/schedules` | `Schedules` | `farmer`, `agronomist`, `admin` |

## Protected Farmer Routes

| Path | Component | Allowed Roles |
|---|---|---|
| `/dashboard` | `Dashboard` | `farmer`, `admin` |
| `/farms` | `FarmManagement` | `farmer`, `admin` |
| `/intelligence` | `PredictiveIntelligence` | `farmer`, `admin` |
| `/disease-diagnosis` | `DiseaseDiagnosis` | `farmer`, `admin` |
| `/reports` | `Reports` | `farmer`, `admin` |
| `/operations` | `FarmOperations` | `farmer`, `admin` |
| `/finance` | `Finance` | `farmer`, `admin` |
| `/crop-health` | `CropHealthMonitoring` | `farmer`, `admin` |
| `/soil` | `SoilAdvisor` | `farmer`, `admin` |
| `/irrigation` | `IrrigationIntelligence` | `farmer`, `admin` |
| `/equipment-rental` | `EquipmentRental` | `farmer`, `admin` |
| `/subsidies` | `GovernmentSubsidies` | `farmer`, `admin` |
| `/live-market` | `LiveMarket` | `farmer`, `admin` |
| `/book-consultation` | `BookConsultation` | `farmer`, `admin` |

## Protected Agronomist & Admin Routes

| Path | Component | Allowed Roles |
|---|---|---|
| `/agronomist` | `AgronomistDashboard` | `agronomist`, `admin` |
| `/yield` | `YieldPrediction` | `agronomist`, `admin` |
| `/climate` | `ClimateRisk` | `agronomist`, `admin` |
| `/simulator` | `ClimateSimulator` | `agronomist`, `admin` |
| `/sustainability` | `SustainabilityScore` | `agronomist`, `admin` |
| `/admin` | `AdminDashboard` | `admin` |

## Legacy Redirect Aliases (Preserved for URL Compatibility)

| Legacy Path | Target | Query Preserved |
|---|---|---|
| `/crop-health-monitoring` | `/crop-health` | Yes |
| `/soil-advisor`, `/soil-intelligence` | `/soil` | Yes |
| `/crop-switching`, `/crop-resilience` | `/intelligence?tab=crop-switching` | Yes |
| `/irrigation-intelligence` | `/irrigation` | Yes |
| `/land-intelligence` | `/farms` | Yes |
| `/commerce`, `/commerce/marketplace`, `/marketplace` | `/live-market` | No |
| `/commerce/equipment-rental` | `/equipment-rental` | Yes |
| `/government-subsidies` | `/subsidies` | Yes |
| `/market`, `/market-analysis` | `/live-market` | Yes |
| `/investors`, `/investors-hub` | `/dashboard` | No |
| `/yield-prediction` | `/yield` | Direct route |
| `/climate-risk` | `/climate` | Direct route |
| `/climate-simulator` | `/simulator` | Direct route |
| `/sustainability-score`, `/sustainability-index` | `/sustainability` | Direct route |
