import { env } from '../config/env';

/**
 * Masks internal error messages (e.g. Mongoose/driver details) in production HTTP 500 responses
 * while still logging the full error message server-side.
 */
export const safeErr = (
  err: unknown,
  fallback = 'Internal server error.',
  context?: string
): string => {
  const detail = err instanceof Error ? err.message : String(err ?? fallback);
  if (env.NODE_ENV === 'production') {
    console.error(context ? `[${context}]` : '[API 500]', detail);
    return fallback;
  }
  return detail || fallback;
};
