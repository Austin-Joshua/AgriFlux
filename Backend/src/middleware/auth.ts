import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../../../Database/Models/User';
import { isDBConnected } from '../config/db';
import { env, getOwnerAdminEmail } from '../config/env';

const JWT_SECRET = env.JWT_SECRET;

export const isOwnerAdminEmail = (email?: unknown): boolean => {
  const owner = getOwnerAdminEmail();
  return Boolean(owner && typeof email === 'string' && email.trim().toLowerCase() === owner);
};

let socketRevoker: ((userId: string) => void) | null = null;

export const registerSocketRevoker = (fn: (userId: string) => void) => {
  socketRevoker = fn;
};

export const revokeUserSockets = (userId: string) => {
  if (socketRevoker && userId) {
    socketRevoker(userId);
  }
};

/**
 * Verifies the JWT's tokenVersion (`tv`) against MongoDB when a persistent DB is active.
 * Shared by REST auth middleware and Socket.IO handshake / iot-control guards.
 */
export const isTokenVersionValid = async (decoded: any): Promise<boolean> => {
  if (
    decoded?.id &&
    (isDBConnected || mongoose.connection.readyState === 1 || User.db?.readyState === 1) &&
    mongoose.isValidObjectId(String(decoded.id))
  ) {
    const account: any = await User.findById(decoded.id).select('tokenVersion').lean();
    if (!account) return false;
    // Treat legacy tokens without a `tv` claim as version 0 so raising tokenVersion revokes them.
    const tokenTv = typeof decoded.tv === 'number' ? decoded.tv : 0;
    return (account.tokenVersion ?? 0) === tokenTv;
  }
  return true;
};

export const AUTH_COOKIE_NAME = 'agriflux_token';

let allowedCsrfOrigins: Set<string> = new Set();

export const registerAllowedOrigins = (origins: Iterable<string>) => {
  allowedCsrfOrigins = new Set(Array.from(origins).filter(Boolean));
};

export const extractCookieToken = (cookieHeader?: string): string | undefined => {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === AUTH_COOKIE_NAME) {
      const val = part.slice(idx + 1).trim();
      if (!val) return undefined;
      try {
        return decodeURIComponent(val);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
};

/**
 * Extracts a JWT from either the Authorization Bearer header or the httpOnly auth cookie,
 * returning which source supplied it so CSRF Origin checks run on cookie-only mutations.
 */
export const extractAuthTokenWithSource = (
  req: Request
): { token?: string; source?: 'bearer' | 'cookie' } => {
  const header = req.header('Authorization');
  if (header?.startsWith('Bearer ')) {
    const t = header.slice(7).trim();
    if (t) return { token: t, source: 'bearer' };
  }
  const cookieToken = extractCookieToken(req.header('Cookie'));
  return cookieToken ? { token: cookieToken, source: 'cookie' } : {};
};

export const extractAuthToken = (req: Request): string | undefined =>
  extractAuthTokenWithSource(req).token;

export const isAllowedCookieMutationOrigin = (req: Request): boolean => {
  if (allowedCsrfOrigins.size === 0) return false;
  const originHeader = req.header('Origin');
  if (originHeader) {
    return allowedCsrfOrigins.has(originHeader);
  }
  const referer = req.header('Referer');
  if (referer) {
    try {
      return allowedCsrfOrigins.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }
  return false;
};

export const auth = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token, source } = extractAuthTokenWithSource(req);

    if (!token) {
      return res.status(401).json({ message: 'No authorization token, access denied' });
    }

    // CSRF guard: cookie-authenticated state-changing requests must originate from an allowlisted origin.
    if (
      source === 'cookie' &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      !isAllowedCookieMutationOrigin(req)
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: cross-site cookie mutation blocked.',
      });
    }

    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as any;

    if (decoded?.scope === 'socket') {
      return res.status(401).json({
        success: false,
        message: 'Socket-only token cannot be used for REST API requests.',
      });
    }

    if (!(await isTokenVersionValid(decoded))) {
      return res.status(401).json({ message: 'Session has been revoked. Please sign in again.' });
    }

    // Hard lock: only the single designated owner email may exercise admin privileges
    if (decoded?.role === 'admin' && !isRealAdmin(decoded)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: administrator access is restricted to the designated owner account.',
      });
    }

    (req as any).user = decoded;
    // Demo accounts are strictly read-only except commanding owned simulated devices (checked in controller)
    // and running the pure in-memory climate sensitivity calculation.
    const reqPath = (req.originalUrl || '').split('?')[0];
    const isDemoAllowedPost =
      req.method === 'POST' &&
      (reqPath === '/api/iot-data/control' ||
        reqPath === '/api/ai/simulate-climate' ||
        reqPath === '/api/auth/socket-token');
    if (
      decoded?.isDemo === true &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      !isDemoAllowedPost
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: demo accounts are read-only and cannot modify records.',
      });
    }
    next();
  } catch (error) {
    res.status(401).json({ message: 'Token is not valid' });
  }
};

export const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const isRealAdmin = (user: any): boolean =>
  Boolean(user && user.role === 'admin' && user.isDemo !== true && isOwnerAdminEmail(user.email));

export const isOwnerOrAdmin = (ownerId: any, user: any): boolean => {
  if (!user) return false;
  if (isRealAdmin(user)) return true;
  return String(ownerId) === String(user.id);
};

export const requireRole =
  (...roles: string[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user;
    if (!user) {
      return res
        .status(401)
        .json({ success: false, message: 'Access denied: authentication required.' });
    }
    const userRole = user.role;
    if (userRole === 'admin' && !isRealAdmin(user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: administrator access is restricted to the designated owner account.',
      });
    }
    if (!userRole || !roles.includes(userRole)) {
      return res
        .status(403)
        .json({ success: false, message: 'Access denied: insufficient permissions.' });
    }
    next();
  };
