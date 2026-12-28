// On Vercel deployments, always route /api through the same-origin proxy rewrite in vercel.json
// so the httpOnly auth cookie is first-party (SameSite=Lax) in Safari, Firefox, Brave, and Chrome.
const isVercelHost =
  typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app');

export const API_URL = isVercelHost ? '/api' : import.meta.env.VITE_API_URL || '/api';

// Administrator ownership is verified exclusively by the backend OWNER_ADMIN_EMAIL env var
// and returned as `user.isOwnerAdmin` (no owner email is hardcoded in this public repository).
export const isOwnerAdminUser = (
  user?: { role?: string; isDemo?: boolean; isOwnerAdmin?: boolean } | null
): boolean => Boolean(user && user.role === 'admin' && user.isDemo !== true && user.isOwnerAdmin === true);
