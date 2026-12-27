// On Vercel deployments, always route /api through the same-origin proxy rewrite in vercel.json
// so the httpOnly auth cookie is first-party (SameSite=Lax) in Safari, Firefox, Brave, and Chrome.
const isVercelHost =
  typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app');

export const API_URL = isVercelHost ? '/api' : import.meta.env.VITE_API_URL || '/api';

// Single designated owner administrator account across AgriFlux.
export const OWNER_ADMIN_EMAIL = 'austinjoshuamj@gmail.com';

export const isOwnerAdminUser = (
  user?: { role?: string; isDemo?: boolean; email?: string } | null
): boolean =>
  Boolean(
    user &&
      user.role === 'admin' &&
      user.isDemo !== true &&
      typeof user.email === 'string' &&
      user.email.trim().toLowerCase() === OWNER_ADMIN_EMAIL
  );
