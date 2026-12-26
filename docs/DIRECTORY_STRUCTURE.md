# AgriFlux — Repository Directory Structure (`DIRECTORY_STRUCTURE.md`)

No existing tracked files were moved during consolidation to avoid breaking imports, CI/CD paths, Render/Vercel roots, or test assertions.

```text
AgriFlux/
├── .github/                  # CI workflows (build/test/docker)
├── Backend/                  # Express + TypeScript API (Render Free Web Service)
│   ├── src/
│   │   ├── config/           # Environment validation & MongoDB connection
│   │   ├── controllers/      # Route handlers (auth, disease, iot, etc.)
│   │   ├── middleware/       # JWT auth, role checks, validation
│   │   ├── routes/           # 20 Express routers (151 endpoints)
│   │   ├── scripts/          # CLI seeding, ingestion & verification scripts
│   │   ├── services/         # Domain logic (FieldIntelligence, Market, Disease, IoT)
│   │   └── tests/            # 34-suite integration & security test harness
│   └── ml/                   # Python FastAPI ML Service & research pipelines
│       ├── disease/          # Paddy Disease training & eval (EfficientNet-B0)
│       ├── yield_model/      # DES APY + Open-Meteo yield pipeline (research only)
│       ├── service/          # FastAPI apps (app.py, onnx_app.py) & loaders
│       ├── scripts/          # Release fetcher, ONNX export, safetensors conversion
│       ├── tests/            # pytest suite (104 tests)
│       └── artifacts/        # Git-ignored local weights, splits & candidate outputs
├── Data/                     # Git-ignored raw/cached ML datasets (~1.08 GB local)
│   └── datasets/
│       ├── paddy-doctor/     # Paddy disease image dataset (13,880 JPGs)
│       └── yield/            # DES APY .xls + 38/38 Open-Meteo weather cache JSONs
├── Database/Models/          # 30 shared Mongoose schemas
├── Frontend/                 # React + TypeScript + Vite + Tailwind (Vercel)
│   ├── public/               # Static images, equipment renders, official scheme logos
│   └── src/
│       ├── components/       # Shared UI, sidebar, landing sections, charts
│       ├── context/          # AuthContext, ThemeContext
│       ├── i18n/             # 6-language JSON locales (en, hi, ta, te, kn, ml)
│       ├── layouts/          # AuthLayout
│       ├── pages/            # Role-based pages (Farmer, Agronomist, Admin, Public)
│       ├── services/         # API & global search clients
│       ├── styles/           # Landing & shared CSS
│       └── utils/            # Helpers & commodity visuals
├── IoT/                      # ESP32 firmware sketch & hardware docs
├── Logo/                     # Source branding asset
├── docs/                     # Canonical documentation & consolidation reports
└── reports/                  # Historical QA & Quantex remediation reports
```
