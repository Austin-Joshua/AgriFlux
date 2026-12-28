import dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

/**
 * Interface for environment variables
 */
interface EnvConfig {
  NODE_ENV: string;
  PORT: number;
  MONGODB_URI: string;
  JWT_SECRET: string;
  FRONTEND_URL: string;
  JWT_EXPIRE: string;
  FIREBASE_PROJECT_ID: string;
  FIREBASE_CLIENT_EMAIL: string;
  FIREBASE_PRIVATE_KEY: string;
  ALLOW_DEMO_LOGIN: boolean;
  OWNER_ADMIN_EMAIL: string;
  AUDIT_SIGNING_KEY: string;
  AUDIT_LEGACY_VERIFY_KEYS: string[];
  AUDIT_LEGACY_MAX_BLOCK_INDEX: number | null;
  ML_SERVICE_URL: string;
  ML_INTERNAL_API_KEY: string;
  ML_SERVICE_TIMEOUT_MS: number;
  COPERNICUS_STAC_URL: string;
}

/**
 * Get and validate environment variables with resilient cloud container fallbacks
 */
const getEnv = (): EnvConfig => {
  const envStatus = process.env.NODE_ENV || 'development';

  const coreEnv = ['MONGODB_URI', 'JWT_SECRET'];
  const missingCore = coreEnv.filter((key) => !process.env[key]);

  if (missingCore.length > 0) {
    console.warn(
      `⚠️  [CONFIG NOTICE] Core variables not set: ${missingCore.join(', ')}. Using resilient fallbacks.`
    );
  }

  const firebaseKeys = ['FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'];
  const missingFirebase = firebaseKeys.filter((key) => !process.env[key]);
  if (missingFirebase.length > 0) {
    console.warn(
      `ℹ️  [CONFIG NOTICE] Firebase credentials not configured (${missingFirebase.join(', ')}). Email/password and JWT authentication remain active.`
    );
  }

  // Never silently synthesize an ephemeral JWT_SECRET in production.
  // Production must fail fast via validateProductionSecurity() when JWT_SECRET is missing or weak.
  const defaultJwt = envStatus === 'production' ? '' : 'agriflux_default_secret_change_me';

  return {
    NODE_ENV: envStatus,
    PORT: parseInt(process.env.PORT || '5001', 10),
    MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/agriflux',
    JWT_SECRET: process.env.JWT_SECRET || defaultJwt,
    FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:3000',
    JWT_EXPIRE: process.env.JWT_EXPIRE || '7d',
    FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID || 'agriflux-demo',
    FIREBASE_CLIENT_EMAIL:
      process.env.FIREBASE_CLIENT_EMAIL || 'firebase-adminsdk@agriflux.iam.gserviceaccount.com',
    FIREBASE_PRIVATE_KEY: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    ALLOW_DEMO_LOGIN: process.env.ALLOW_DEMO_LOGIN === 'true' || envStatus !== 'production',
    OWNER_ADMIN_EMAIL: (process.env.OWNER_ADMIN_EMAIL || '').trim().toLowerCase(),
    AUDIT_SIGNING_KEY: process.env.AUDIT_SIGNING_KEY || '',
    AUDIT_LEGACY_VERIFY_KEYS: (process.env.AUDIT_LEGACY_VERIFY_KEYS || '')
      .split(',')
      .map((k) => k.trim())
      .filter((k) => k.length > 0),
    AUDIT_LEGACY_MAX_BLOCK_INDEX: (() => {
      const raw = (process.env.AUDIT_LEGACY_MAX_BLOCK_INDEX ?? '').trim();
      if (!raw) return null;
      if (!/^\d+$/.test(raw)) return -1; // Explicit invalid sentinel so verification fails closed
      const parsed = Number(raw);
      return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : -1;
    })(),
    ML_SERVICE_URL: (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8001').replace(/\/$/, ''),
    ML_INTERNAL_API_KEY: process.env.ML_INTERNAL_API_KEY || '',
    ML_SERVICE_TIMEOUT_MS: Math.max(
      3000,
      parseInt(process.env.ML_SERVICE_TIMEOUT_MS || '55000', 10) || 55000
    ),
    COPERNICUS_STAC_URL: (
      process.env.COPERNICUS_STAC_URL || 'https://stac.opensearch.dataspace.copernicus.eu/v1'
    ).replace(/\/+$/, ''),
  };
};

export const env = getEnv();

/**
 * Returns the normalized single-owner administrator email configured via OWNER_ADMIN_EMAIL.
 * Never hardcoded in the repository; returns '' when unset so no account receives admin access.
 */
export const getOwnerAdminEmail = (): string =>
  (env.OWNER_ADMIN_EMAIL || process.env.OWNER_ADMIN_EMAIL || '').trim().toLowerCase();

/**
 * Strict production security validator.
 * Validates that production environments fail safely when required secrets
 * are absent, weak, or left as obvious development placeholders.
 * Never prints secret values to logs or console.
 */
export const validateProductionSecurity = (
  targetEnv?: Partial<EnvConfig>
): { valid: boolean; errors: string[] } => {
  const current = targetEnv || env;
  const errors: string[] = [];

  if (current.NODE_ENV === 'production') {
    const rawJwt =
      targetEnv?.JWT_SECRET !== undefined
        ? targetEnv.JWT_SECRET
        : process.env.JWT_SECRET || current.JWT_SECRET;
    if (
      !rawJwt ||
      rawJwt === 'agriflux_default_secret_change_me' ||
      rawJwt === 'your_jwt_secret_key' ||
      rawJwt === 'agriflux_development_secret_2026'
    ) {
      errors.push('JWT_SECRET is missing or using an insecure development placeholder.');
    } else if (rawJwt.length < 32) {
      errors.push('JWT_SECRET is too short (< 32 characters) for production HMAC-SHA256 signing.');
    }

    const rawMongo =
      targetEnv?.MONGODB_URI !== undefined
        ? targetEnv.MONGODB_URI
        : process.env.MONGODB_URI || current.MONGODB_URI;
    if (!rawMongo || rawMongo.includes('localhost') || rawMongo.includes('127.0.0.1')) {
      errors.push('MONGODB_URI must point to an authorized cluster in production, not localhost.');
    }

    const rawMlUrl =
      targetEnv?.ML_SERVICE_URL !== undefined
        ? targetEnv.ML_SERVICE_URL
        : process.env.ML_SERVICE_URL || current.ML_SERVICE_URL;
    const rawMlKey =
      targetEnv?.ML_INTERNAL_API_KEY !== undefined
        ? targetEnv.ML_INTERNAL_API_KEY
        : process.env.ML_INTERNAL_API_KEY || current.ML_INTERNAL_API_KEY;
    if (
      rawMlUrl &&
      !rawMlUrl.includes('127.0.0.1') &&
      !rawMlUrl.includes('localhost') &&
      !rawMlKey
    ) {
      errors.push(
        'ML_INTERNAL_API_KEY must be set when ML_SERVICE_URL points to a remote host in production.'
      );
    }

    const rawAuditKey =
      targetEnv?.AUDIT_SIGNING_KEY !== undefined
        ? targetEnv.AUDIT_SIGNING_KEY
        : process.env.AUDIT_SIGNING_KEY || current.AUDIT_SIGNING_KEY;
    if (rawAuditKey && rawAuditKey.length < 32) {
      errors.push(
        'AUDIT_SIGNING_KEY is too short (< 32 characters) for production HMAC-SHA256 signing.'
      );
    }

    const rawFrontendUrl =
      targetEnv?.FRONTEND_URL !== undefined ? targetEnv.FRONTEND_URL : process.env.FRONTEND_URL;
    if (
      rawFrontendUrl &&
      !rawFrontendUrl.startsWith('https://') &&
      !rawFrontendUrl.includes('localhost')
    ) {
      errors.push('FRONTEND_URL must use https:// in production.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
};
