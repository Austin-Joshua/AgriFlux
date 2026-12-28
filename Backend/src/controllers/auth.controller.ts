import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import mongoose from 'mongoose';
import User from '../../../Database/Models/User';
import { isDBConnected } from '../config/db';
import { env } from '../config/env';
import { blockchain } from '../services/blockchain.service';
import {
  AUTH_COOKIE_NAME,
  extractAuthToken,
  isOwnerAdminEmail,
  isRealAdmin,
  revokeUserSockets,
} from '../middleware/auth';
import { safeErr } from '../utils/errors';

const JWT_SECRET = env.JWT_SECRET;

const cookieOptions = () => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
});

const setAuthCookie = (res: Response, token: string) => {
  if (typeof res.cookie === 'function') {
    res.cookie(AUTH_COOKIE_NAME, token, {
      ...cookieOptions(),
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
};

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const generateOneTimeCode = (): string => {
  let raw = '';
  for (let i = 0; i < 8; i++) {
    raw += RECOVERY_ALPHABET[crypto.randomInt(0, RECOVERY_ALPHABET.length)];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
};

const normalizeRecoveryCode = (code: string): string =>
  String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

const hashRecoveryCode = (normalizedCode: string): string =>
  crypto.createHash('sha256').update(normalizedCode).digest('hex');

const constantTimeHashEqual = (aHex: string, bHex: string): boolean => {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(aHex, 'hex'), Buffer.from(bHex, 'hex'));
  } catch {
    return false;
  }
};

// ── Phone Normalization Helper ───────────────────────────────────────────────
export const normalizePhone = (phoneStr: string): string => {
  if (!phoneStr) return '';
  // Strip all non-digit characters except leading plus
  const digitsOnly = phoneStr.replace(/[^\d]/g, '');
  // If Indian country code prefix 91 is present on a 12-digit number, strip it to 10 digits
  if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
    return digitsOnly.slice(2);
  }
  return digitsOnly;
};

// ── Brute-Force Login Defense Map (15-minute lock on 5 failed attempts) ───────
interface LoginAttemptRecord {
  count: number;
  lockUntil: number;
}
const loginAttemptsMap = new Map<string, LoginAttemptRecord>();
const resetCodeAttemptsMap = new Map<string, LoginAttemptRecord>();

// Periodic sweeper for stale login & reset attempts (prevents memory exhaustion CWE-400)
const cleanupStaleAuthMaps = () => {
  const now = Date.now();
  for (const map of [loginAttemptsMap, resetCodeAttemptsMap]) {
    for (const [key, record] of map.entries()) {
      if (record.lockUntil < now && now - record.lockUntil > 15 * 60 * 1000) {
        map.delete(key);
      }
    }
  }
};
setInterval(cleanupStaleAuthMaps, 10 * 60 * 1000).unref();

// ── In-Memory Demo Users Store (Dual-indexed by Email & Clean Phone) ──────────
const demoUsersList = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Demo Farmer (Ravi Kumar)',
    role: 'farmer',
    password: 'password123',
    farmName: 'Green Valley Farm',
    location: 'Karnataka, India',
    email: 'farmer@agriflux.com',
    phone: '9876543210',
    displayPhone: '+91 98765 43210',
    isDemo: true,
  },
  {
    id: '22222222-2222-4222-9222-222222222222',
    name: 'Demo Agronomist (Dr. Priya Sharma)',
    role: 'agronomist',
    password: 'agro123',
    email: 'agronomist@agriflux.com',
    phone: '9876543211',
    displayPhone: '+91 98765 43211',
    isDemo: true,
  },
];

const inMemoryUsers = new Map<string, any>();
const registerInMemoryUser = (u: any) => {
  if (u.email) inMemoryUsers.set(u.email.toLowerCase().trim(), u);
  if (u.phone) inMemoryUsers.set(normalizePhone(u.phone), u);
  if (u.displayPhone) inMemoryUsers.set(u.displayPhone.replace(/\s+/g, ''), u);
};

export const findInMemoryAgronomistById = (expertId: string): any | null => {
  for (const u of inMemoryUsers.values()) {
    if (u?.role === 'agronomist' && String(u.id || u._id) === expertId) {
      return u;
    }
  }
  return null;
};

// Seed demo users
demoUsersList.forEach(registerInMemoryUser);

/**
 * POST /api/auth/register
 * Registers a new farmer account using email and/or phone number with password.
 */
export const register = async (req: Request, res: Response) => {
  try {
    const { phone, password, name, farmName, location, email } = req.body || {};

    // ── Check In-Memory Store if DB Offline in Production ───────────────────
    if (!isDBConnected && (env.NODE_ENV === 'production' || !env.ALLOW_DEMO_LOGIN)) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. Registration requires persistent storage.',
      });
    }

    if (
      typeof password !== 'string' ||
      typeof name !== 'string' ||
      (phone !== undefined && typeof phone !== 'string') ||
      (email !== undefined && typeof email !== 'string') ||
      !password ||
      !name.trim() ||
      (!phone && !email)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please provide full name, password, and mobile number or email.',
      });
    }

    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters and include both letters and numbers.',
      });
    }

    let cleanPhone = phone ? normalizePhone(phone) : '';
    if (phone) {
      if (cleanPhone.length < 10) {
        return res.status(400).json({
          success: false,
          message: 'Please provide a valid 10-digit mobile number.',
        });
      }
    } else {
      // In email-only registration, do not synthesize fake phone numbers to prevent collision with real users
      cleanPhone = '';
    }

    const cleanEmail = email ? email.toLowerCase().trim() : undefined;
    const assignedRole = 'farmer'; // Server-enforced role

    // ── Check In-Memory Store if DB Offline ──────────────────────────────────
    if (!isDBConnected) {
      if (
        (cleanPhone && inMemoryUsers.has(cleanPhone)) ||
        (cleanEmail && inMemoryUsers.has(cleanEmail))
      ) {
        return res.status(400).json({
          success: false,
          message: 'An account with this mobile number or email already exists. Please log in.',
        });
      }

      const newId = crypto.randomUUID();
      const mockUser = {
        id: newId,
        _id: newId,
        phone: cleanPhone || '',
        password,
        name,
        farmName: farmName || 'My AgriFlux Farm',
        location: location || 'India',
        role: assignedRole,
        email: cleanEmail || '',
        phoneVerified: false,
        emailVerified: false,
        isDemo: true,
      };

      registerInMemoryUser(mockUser);

      // Cryptographically seal registration in blockchain ledger
      try {
        await blockchain.addBlock('USER_CREDIBILITY', {
          event: 'USER_REGISTRATION_VERIFIED',
          userId: mockUser.id,
          name: mockUser.name,
          role: mockUser.role,
          securityLevel: cleanPhone ? 'PHONE_REGISTERED' : 'EMAIL_REGISTERED',
        });
      } catch (auditErr: any) {
        console.warn('⚠️ [AUTH AUDIT] Block append notice:', auditErr.message);
      }

      const token = jwt.sign(
        {
          id: mockUser.id,
          role: mockUser.role,
          phone: mockUser.phone,
          email: mockUser.email,
          isDemo: true,
        },
        JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '7d' }
      );

      return res.status(201).json({
        success: true,
        token,
        user: {
          id: mockUser.id,
          phone: mockUser.phone,
          name: mockUser.name,
          farmName: mockUser.farmName,
          location: mockUser.location,
          role: mockUser.role,
          email: mockUser.email,
          phoneVerified: false,
        },
      });
    }

    // ── Persistent Database Mode ────────────────────────────────────────────
    const existing = await User.findOne({
      $or: [
        ...(cleanPhone ? [{ phone: cleanPhone }] : []),
        ...(cleanEmail ? [{ email: cleanEmail }] : []),
      ],
    });

    if (existing) {
      return res.status(400).json({
        success: false,
        message: 'An account with this mobile number or email already exists. Please log in.',
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const newUser = await User.create({
      id: crypto.randomUUID(),
      phone: cleanPhone || undefined,
      password: hashedPassword,
      name,
      farmName: farmName || 'My AgriFlux Farm',
      location: location || 'India',
      role: assignedRole,
      email: cleanEmail,
      phoneVerified: false,
      emailVerified: false,
    });

    // Seal user credibility in blockchain ledger
    try {
      await blockchain.addBlock('USER_CREDIBILITY', {
        event: 'USER_REGISTRATION_VERIFIED',
        userId: newUser.id,
        role: newUser.role,
        securityLevel: cleanPhone ? 'PHONE_REGISTERED' : 'EMAIL_REGISTERED',
      });
    } catch (auditErr: any) {
      console.warn('⚠️ [AUTH AUDIT] Block append notice:', auditErr.message);
    }

    const token = jwt.sign(
      {
        id: newUser._id,
        role: newUser.role,
        phone: newUser.phone,
        email: newUser.email,
        tv: newUser.tokenVersion ?? 0,
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    setAuthCookie(res, token);

    res.status(201).json({
      success: true,
      token,
      user: {
        id: newUser.id,
        mongoId: newUser._id,
        phone: newUser.phone,
        name: newUser.name,
        farmName: newUser.farmName,
        location: newUser.location,
        role: newUser.role,
        email: newUser.email,
        phoneVerified: false,
      },
    });
  } catch (error: any) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'An account with this mobile number or email already exists.',
      });
    }
    res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

/**
 * POST /api/auth/login
 * Unified multi-method login: Authenticates via either Email OR Phone Number with Password.
 */
export const login = async (req: Request, res: Response) => {
  try {
    const { identifier, password } = req.body || {};

    if (
      typeof identifier !== 'string' ||
      typeof password !== 'string' ||
      !identifier.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please provide Email or Phone Number, and Password.',
      });
    }

    const rawId = identifier.trim();
    const cleanPhone = normalizePhone(rawId);
    const cleanEmail = rawId.toLowerCase();
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const clientKey = `${cleanEmail || cleanPhone}::${clientIp}`;

    // ── Brute-Force Defense: Check Lockout ───────────────────────────────────
    const attemptRecord = loginAttemptsMap.get(clientKey);
    if (attemptRecord && attemptRecord.lockUntil > Date.now()) {
      const waitMinutes = Math.ceil((attemptRecord.lockUntil - Date.now()) / (60 * 1000));
      return res.status(429).json({
        success: false,
        message: `Too many failed login attempts. Account temporarily locked for ${waitMinutes} minute(s) to protect your security.`,
      });
    }

    const recordFailedAttempt = () => {
      const priorCount =
        attemptRecord && attemptRecord.lockUntil > 0 && attemptRecord.lockUntil <= Date.now()
          ? 0
          : attemptRecord?.count || 0;
      const current = priorCount + 1;
      if (current >= 5) {
        loginAttemptsMap.set(clientKey, { count: current, lockUntil: Date.now() + 15 * 60 * 1000 });
      } else {
        loginAttemptsMap.set(clientKey, { count: current, lockUntil: 0 });
      }
    };

    // ── Offline Demo / Fallback Mode ────────────────────────────────────────
    if (!isDBConnected) {
      if (env.NODE_ENV === 'production' || !env.ALLOW_DEMO_LOGIN) {
        return res.status(503).json({
          success: false,
          message: 'Authentication service unavailable while database is offline.',
        });
      }

      // Check by clean email OR by clean phone number
      const demo =
        inMemoryUsers.get(cleanEmail) ||
        (cleanPhone ? inMemoryUsers.get(cleanPhone) : null) ||
        inMemoryUsers.get(rawId);

      if (
        demo &&
        (demo.password === password ||
          (await bcrypt.compare(password, demo.password).catch(() => false)))
      ) {
        loginAttemptsMap.delete(clientKey);
        const token = jwt.sign(
          { id: demo.id, role: demo.role, email: demo.email, phone: demo.phone, isDemo: true },
          JWT_SECRET,
          { expiresIn: '7d' }
        );
        return res.json({
          success: true,
          token,
          user: {
            id: demo.id,
            name: demo.name,
            role: demo.role,
            email: demo.email || '',
            phone: demo.displayPhone || demo.phone || '',
            farmName: demo.farmName || '',
            location: demo.location || '',
            phoneVerified: true,
            isDemo: true,
          },
        });
      }

      if (demo) {
        recordFailedAttempt();
        return res
          .status(400)
          .json({ success: false, message: 'Invalid email/mobile number or password.' });
      }
      return res.status(400).json({
        success: false,
        message: 'Invalid email/mobile number or password.',
      });
    }

    // ── Persistent Database Mode ────────────────────────────────────────────
    const user = await User.findOne({
      $or: [
        { email: cleanEmail },
        ...(cleanPhone ? [{ phone: cleanPhone }] : []),
        { phone: rawId },
      ],
    }).select('+password');

    // Constant-time execution defense: execute dummy hash comparison when user is missing to neutralize timing enumeration
    const DUMMY_HASH = '$2a$10$e8A2pB9yC1zD2e3f4g5h6ueKqE5lG7mH8nI9oJ0pK1qL2rM3sN4tO';
    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH).catch(() => false);
      recordFailedAttempt();
      return res.status(400).json({
        success: false,
        message: 'Invalid email/mobile number or password.',
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      recordFailedAttempt();
      return res
        .status(400)
        .json({ success: false, message: 'Invalid email/mobile number or password.' });
    }

    // Permanently block demo admin and any non-owner admin account from logging in
    if (
      String(user.email || '')
        .trim()
        .toLowerCase() === 'admin@agriflux.com' ||
      (user.role === 'admin' && (user.isDemo === true || !isOwnerAdminEmail(user.email)))
    ) {
      return res.status(403).json({
        success: false,
        message: 'Administrator access is restricted exclusively to the designated owner account.',
      });
    }

    // Refuse default admin credentials in production even if a legacy DB record retains the hash
    if (env.NODE_ENV === 'production' && user.role === 'admin' && password === 'admin123') {
      return res.status(403).json({
        success: false,
        message:
          'Default administrator credentials are disabled in production. Please rotate the administrator password.',
      });
    }

    loginAttemptsMap.delete(clientKey);

    const token = jwt.sign(
      {
        id: user._id,
        role: user.role,
        phone: user.phone,
        email: user.email,
        isDemo: Boolean(user.isDemo),
        tv: user.tokenVersion ?? 0,
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    setAuthCookie(res, token);

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        mongoId: user._id,
        phone: user.phone,
        name: user.name,
        farmName: user.farmName,
        location: user.location,
        role: user.role,
        email: user.email,
        phoneVerified: user.phoneVerified,
        isDemo: Boolean(user.isDemo),
        isOwnerAdmin: isRealAdmin(user),
      },
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

/**
 * POST /api/auth/social-login
 * Google Sign-In with Automatic Account Merging:
 * If an existing account matches the Google email OR phone, map to the SAME account
 * to eliminate redundant duplicate accounts.
 */
export const socialLogin = async (req: Request, res: Response) => {
  try {
    const { idToken, farmName, location, phone } = req.body;

    if (typeof idToken !== 'string' || !idToken.trim()) {
      return res.status(400).json({ success: false, message: 'Firebase ID token is required.' });
    }

    // Verify token with Firebase Admin SDK
    let decodedToken: any;
    try {
      const { adminAuth } = await import('../config/firebase-admin');
      decodedToken = await adminAuth.verifyIdToken(idToken);
    } catch (firebaseErr: any) {
      // In production, strictly fail closed — never permit unverified token decoding
      if (env.NODE_ENV === 'production') {
        return res.status(401).json({
          success: false,
          message:
            'Invalid or forged authentication token. Cryptographic signature verification failed.',
        });
      }

      console.warn('Firebase token verification fallback for dev/demo:', firebaseErr.message);
      // In local dev without Google service credentials, decode token payload safely
      try {
        const parts = idToken.split('.');
        if (parts.length === 3) {
          decodedToken = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf-8'));
        }
      } catch {
        /* fallback to error */
      }

      if (!decodedToken || (!decodedToken.email && !decodedToken.user_id)) {
        return res.status(401).json({
          success: false,
          message: 'Invalid or expired Google authentication credentials.',
        });
      }
    }

    // Security Verification: Reject accounts with unverified Google email addresses
    if (decodedToken.email_verified === false) {
      return res.status(403).json({
        success: false,
        message:
          'Google email address is not verified. Please verify your email with Google before signing in.',
      });
    }

    const googleEmail = (decodedToken.email || '').toLowerCase().trim();
    const googleUid = decodedToken.uid || decodedToken.user_id || crypto.randomUUID();
    const name = decodedToken.name || (googleEmail ? googleEmail.split('@')[0] : 'Farmer');
    const picture = decodedToken.picture || '';
    const cleanPhone = phone ? normalizePhone(phone) : '';

    if (!googleEmail) {
      return res.status(400).json({
        success: false,
        message: 'A verified Google email address is required for social authentication.',
      });
    }

    // ── Offline Demo Fallback ───────────────────────────────────────────────
    if (!isDBConnected) {
      // Strictly match by verified email only — never by untrusted client-supplied phone
      const existingDemo = inMemoryUsers.get(googleEmail);

      if (existingDemo) {
        existingDemo.email = existingDemo.email || googleEmail;
        existingDemo.googleId = googleUid;
        const token = jwt.sign(
          {
            id: existingDemo.id,
            role: existingDemo.role,
            email: existingDemo.email,
            isDemo: true,
          },
          JWT_SECRET,
          { algorithm: 'HS256', expiresIn: '7d' }
        );
        return res.json({
          success: true,
          token,
          isNewUser: false,
          user: {
            id: existingDemo.id,
            name: existingDemo.name,
            email: existingDemo.email,
            phone: existingDemo.phone || cleanPhone,
            farmName: existingDemo.farmName,
            location: existingDemo.location,
            role: existingDemo.role,
            avatar: picture,
            phoneVerified: true,
            emailVerified: true,
          },
        });
      }

      // Create new demo user
      const newId = crypto.randomUUID();
      const newDemo = {
        id: newId,
        name,
        email: googleEmail,
        phone: cleanPhone || '9876543210',
        password: 'password123',
        farmName: farmName || 'My Google Smart Farm',
        location: location || 'India',
        role: 'farmer',
        googleId: googleUid,
        emailVerified: true,
        phoneVerified: !!cleanPhone,
        isDemo: true,
      };
      registerInMemoryUser(newDemo);

      const token = jwt.sign(
        { id: newDemo.id, role: newDemo.role, email: newDemo.email, isDemo: true },
        JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '7d' }
      );
      return res.status(201).json({
        success: true,
        token,
        isNewUser: true,
        user: {
          id: newDemo.id,
          name: newDemo.name,
          email: newDemo.email,
          phone: newDemo.phone,
          farmName: newDemo.farmName,
          location: newDemo.location,
          role: newDemo.role,
          avatar: picture,
          emailVerified: true,
          phoneVerified: newDemo.phoneVerified,
          isDemo: true,
        },
      });
    }

    // ── Persistent Database Mode: Account Merging & Unification ─────────────
    // Account Takeover Defense: Match STRICTLY on verified Google email, NEVER untrusted phone parameter
    let user = await User.findOne({ email: googleEmail });
    let isNewUser = false;

    if (user) {
      // Account Takeover Defense: if the existing local account was never email-verified,
      // discard its unverified password and revoke any prior sessions when Google verifies the email.
      const wasUnverified = !user.emailVerified;
      if (wasUnverified) {
        user.password = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      }
      console.log(`🔗 [ACCOUNT MERGED] Unified Google login for verified email: ${user.email}`);
      user.emailVerified = true;
      user.googleId = googleUid;
      if (!user.email && googleEmail) user.email = googleEmail;
      if (farmName && !user.farmName) user.farmName = farmName;
      if (location && !user.location) user.location = location;
      if (!user.id) user.id = String(user._id);
      await user.save();
      if (wasUnverified) {
        revokeUserSockets(String(user._id));
      }
    } else {
      // Create new user record with unpredictable random password hash (never derived from googleUid)
      isNewUser = true;
      const placeholderHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
      user = await User.create({
        id: crypto.randomUUID(),
        name,
        email: googleEmail,
        phone: cleanPhone || undefined,
        password: placeholderHash,
        role: 'farmer',
        farmName: farmName || '',
        location: location || '',
        emailVerified: true,
        phoneVerified: !!cleanPhone,
        googleId: googleUid,
      });
      console.log(`🆕 [NEW USER CREATED] Via Google Auth: ${googleEmail}`);
    }

    // Log login to blockchain ledger
    try {
      await blockchain.addBlock('SECURITY_EVENT', {
        event: isNewUser ? 'SOCIAL_SIGNUP_GOOGLE' : 'ACCOUNT_MERGED_GOOGLE_LOGIN',
        userId: user.id,
        email: user.email,
        accountUnified: !isNewUser,
      });
    } catch (auditErr: any) {
      console.warn('⚠️ [AUTH AUDIT] Block append notice:', auditErr.message);
    }

    const token = jwt.sign(
      {
        id: user._id,
        role: user.role,
        email: user.email,
        phone: user.phone,
        isDemo: Boolean(user.isDemo),
        tv: user.tokenVersion ?? 0,
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    setAuthCookie(res, token);

    res.status(isNewUser ? 201 : 200).json({
      success: true,
      token,
      isNewUser,
      user: {
        id: user.id,
        mongoId: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        farmName: user.farmName,
        location: user.location,
        role: user.role,
        avatar: picture || '',
        emailVerified: true,
        phoneVerified: user.phoneVerified,
        isDemo: Boolean(user.isDemo),
        isOwnerAdmin: isRealAdmin(user),
      },
    });
  } catch (error: any) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email or mobile number already exists.',
      });
    }
    res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const { email } = req.body || {};
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ success: false, message: 'Please provide an email address.' });
    }

    // No transactional email provider is configured in this deployment.
    // Return an honest 501 response without revealing whether the account exists.
    return res.status(501).json({
      success: false,
      code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
      message:
        'Password reset email delivery is not configured on this server. Please contact an administrator for assistance.',
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

export const updateUserRole = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const { role } = req.body;
    const validRoles = ['farmer', 'agronomist', 'admin'];

    if (!role || !validRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: `Invalid role specified. Role must be one of: ${validRoles.join(', ')}.`,
      });
    }

    if (!isDBConnected) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. Role updates require persistent database connection.',
      });
    }

    const actorUser = await findAuthenticatedUser(req);
    if ((req as any).user?.isDemo === true || actorUser?.isDemo === true) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: demo accounts cannot change user roles.',
      });
    }

    const targetUser = await User.findOne({
      $or: [{ id: userId }, ...(mongoose.isValidObjectId(userId) ? [{ _id: userId }] : [])],
    });

    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (targetUser.isDemo) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: demo account roles cannot be modified.',
      });
    }

    // Single-owner admin invariant: only OWNER_ADMIN_EMAIL may hold or keep the admin role
    const targetIsOwner = isOwnerAdminEmail(targetUser.email);
    if (role === 'admin' && !targetIsOwner) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: administrator role is restricted to the designated owner account.',
      });
    }
    if (targetIsOwner && role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: the designated owner administrator account cannot be demoted.',
      });
    }

    targetUser.role = role as 'farmer' | 'agronomist' | 'admin';
    if (!targetUser.id) targetUser.id = String(targetUser._id);
    await targetUser.save();

    return res.json({
      success: true,
      message: `User role successfully updated to ${role}.`,
      user: {
        id: targetUser.id,
        mongoId: targetUser._id,
        name: targetUser.name,
        email: targetUser.email,
        role: targetUser.role,
      },
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

const SUPPORTED_PREF_LANGS = new Set(['en', 'hi', 'ta', 'te', 'kn', 'ml']);
const SUPPORTED_THEMES = new Set(['light', 'dark']);
const SUPPORTED_DENSITIES = new Set(['compact', 'default', 'comfortable']);

const sanitizeUserProfile = (u: any) => ({
  id: u.id,
  name: u.name,
  email: u.email || '',
  phone: u.phone || '',
  role: u.role,
  plan: u.plan || 'free',
  farmName: u.farmName || '',
  location: u.location || '',
  preferences: u.preferences && typeof u.preferences === 'object' ? u.preferences : {},
  emailVerified: Boolean(u.emailVerified),
  phoneVerified: Boolean(u.phoneVerified),
  isDemo: Boolean(u.isDemo),
  isOwnerAdmin: isRealAdmin(u),
  createdAt: u.createdAt,
  updatedAt: u.updatedAt,
});

const findAuthenticatedUser = async (req: Request, includePassword = false) => {
  const jwtUser = (req as any).user;
  if (!jwtUser?.id) return null;
  const uid = String(jwtUser.id);
  const query = User.findOne({
    $or: [{ id: uid }, ...(mongoose.isValidObjectId(uid) ? [{ _id: uid }] : [])],
  });
  return includePassword ? query.select('+password') : query;
};

export const getMe = async (req: Request, res: Response) => {
  try {
    if (!isDBConnected && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. Profile fetch requires persistent database connection.',
      });
    }
    const targetUser = await findAuthenticatedUser(req);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User profile not found.' });
    }
    return res.status(200).json({ success: true, user: sanitizeUserProfile(targetUser) });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

const SOCKET_TOKEN_TTL_SECONDS = 300;

/**
 * POST /api/auth/socket-token
 * Mints a short-lived (5m), socket-only HS256 JWT carrying the caller's current
 * tokenVersion so cross-origin Socket.IO connections work after a cookie-only page reload
 * without ever exposing or persisting the login token in browser storage.
 */
export const issueSocketToken = async (req: Request, res: Response) => {
  try {
    const sessionUser = (req as any).user;
    if (!sessionUser?.id) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    let userId = String(sessionUser.id);
    let role = sessionUser.role;
    let email = sessionUser.email;
    let isDemo = Boolean(sessionUser.isDemo);
    let tokenVersion = typeof sessionUser.tv === 'number' ? sessionUser.tv : 0;

    if (isDBConnected || mongoose.connection.readyState === 1 || User.db?.readyState === 1) {
      const dbUser = await findAuthenticatedUser(req);
      if (!dbUser) {
        return res.status(401).json({ success: false, message: 'User session not found.' });
      }
      userId = String(dbUser._id);
      role = dbUser.role;
      email = dbUser.email;
      isDemo = Boolean(dbUser.isDemo);
      tokenVersion = dbUser.tokenVersion ?? 0;
    }

    const socketToken = jwt.sign(
      {
        id: userId,
        role,
        email,
        isDemo,
        tv: tokenVersion,
        scope: 'socket',
      },
      JWT_SECRET,
      { algorithm: 'HS256', expiresIn: SOCKET_TOKEN_TTL_SECONDS }
    );

    return res.status(200).json({
      success: true,
      token: socketToken,
      scope: 'socket',
      expiresInSeconds: SOCKET_TOKEN_TTL_SECONDS,
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

export const updateProfile = async (req: Request, res: Response) => {
  try {
    if (!isDBConnected && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. Profile updates require persistent database connection.',
      });
    }
    const targetUser = await findAuthenticatedUser(req);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User profile not found.' });
    }

    if ((req as any).user?.isDemo === true || targetUser.isDemo === true) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: demo accounts cannot modify profile settings.',
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const errors: Record<string, string> = {};

    if (body.name !== undefined) {
      if (typeof body.name !== 'string') {
        errors.name = 'Full name must be a string.';
      } else {
        const name = body.name.trim();
        if (name.length < 2 || name.length > 100) {
          errors.name = 'Full name must be between 2 and 100 characters.';
        } else {
          targetUser.name = name;
        }
      }
    }

    if (body.phone !== undefined) {
      if (typeof body.phone !== 'string') {
        errors.phone = 'Mobile number must be a string.';
      } else {
        const rawPhone = body.phone.trim();
        if (rawPhone === '') {
          targetUser.phone = '';
        } else {
          const cleanPhone = normalizePhone(rawPhone);
          if (!/^\d{10}$/.test(cleanPhone)) {
            errors.phone = 'Please enter a valid 10-digit mobile number.';
          } else if (cleanPhone !== normalizePhone(targetUser.phone || '')) {
            const existing = await User.findOne({
              phone: { $eq: cleanPhone },
              _id: { $ne: targetUser._id },
            }).lean();
            if (existing) {
              return res.status(409).json({
                success: false,
                field: 'phone',
                message: 'This mobile number is already registered to another account.',
              });
            }
            targetUser.phone = cleanPhone;
          }
        }
      }
    }

    if (body.farmName !== undefined) {
      if (typeof body.farmName !== 'string') {
        errors.farmName = 'Farm name must be a string.';
      } else {
        const farmName = body.farmName.trim();
        if (farmName.length > 150) {
          errors.farmName = 'Farm name must be 150 characters or fewer.';
        } else {
          targetUser.farmName = farmName;
        }
      }
    }

    if (body.location !== undefined) {
      if (typeof body.location !== 'string') {
        errors.location = 'Location must be a string.';
      } else {
        const location = body.location.trim();
        if (location.length > 200) {
          errors.location = 'Location must be 200 characters or fewer.';
        } else {
          targetUser.location = location;
        }
      }
    }

    const nextPrefs: Record<string, any> =
      targetUser.preferences && typeof targetUser.preferences === 'object'
        ? { ...targetUser.preferences }
        : {};

    if (body.preferences && typeof body.preferences === 'object') {
      const p = body.preferences;
      if (p.preferredLanguage !== undefined) {
        const lang =
          typeof p.preferredLanguage === 'string' ? p.preferredLanguage.toLowerCase() : '';
        if (!SUPPORTED_PREF_LANGS.has(lang)) {
          errors.preferredLanguage = 'Unsupported language code.';
        } else {
          nextPrefs.preferredLanguage = lang;
        }
      }
      if (p.theme !== undefined) {
        const theme = typeof p.theme === 'string' ? p.theme.toLowerCase() : '';
        if (!SUPPORTED_THEMES.has(theme)) {
          errors.theme = 'Theme must be light or dark.';
        } else {
          nextPrefs.theme = theme;
        }
      }
      if (p.density !== undefined) {
        const density = typeof p.density === 'string' ? p.density.toLowerCase() : '';
        if (!SUPPORTED_DENSITIES.has(density)) {
          errors.density = 'Density must be compact, default, or comfortable.';
        } else {
          nextPrefs.density = density;
        }
      }
      if (p.cropTypes !== undefined) {
        if (typeof p.cropTypes !== 'string') {
          errors.cropTypes = 'Crop types must be a string.';
        } else {
          nextPrefs.cropTypes = p.cropTypes.trim().slice(0, 200);
        }
      }
      if (p.soilType !== undefined) {
        if (typeof p.soilType !== 'string') {
          errors.soilType = 'Soil type must be a string.';
        } else {
          nextPrefs.soilType = p.soilType.trim().slice(0, 80);
        }
      }
      if (p.farmSize !== undefined) {
        if (p.farmSize === '' || p.farmSize === null) {
          delete nextPrefs.farmSize;
        } else {
          const sizeNum = Number(p.farmSize);
          if (!Number.isFinite(sizeNum) || sizeNum < 0 || sizeNum > 100000) {
            errors.farmSize = 'Farm size must be a valid number between 0 and 100000 ha.';
          } else {
            nextPrefs.farmSize = sizeNum;
          }
        }
      }
      if (p.notifications && typeof p.notifications === 'object') {
        const allowedNotifs = [
          'yieldAlerts',
          'irrigationReminders',
          'climateRiskAlerts',
          'soilHealthReports',
          'marketPriceUpdates',
          'consultationReminders',
          'weeklyDigest',
          'pushNotifications',
        ];
        const prevNotif =
          nextPrefs.notifications && typeof nextPrefs.notifications === 'object'
            ? { ...nextPrefs.notifications }
            : {};
        for (const k of allowedNotifs) {
          if (typeof p.notifications[k] === 'boolean') prevNotif[k] = p.notifications[k];
        }
        nextPrefs.notifications = prevNotif;
      }
      if (p.privacy && typeof p.privacy === 'object') {
        const allowedPrivacy = ['shareAnonymized', 'locationAccess', 'marketingComm'];
        const prevPriv =
          nextPrefs.privacy && typeof nextPrefs.privacy === 'object'
            ? { ...nextPrefs.privacy }
            : {};
        for (const k of allowedPrivacy) {
          if (typeof p.privacy[k] === 'boolean') prevPriv[k] = p.privacy[k];
        }
        nextPrefs.privacy = prevPriv;
      }
      targetUser.preferences = nextPrefs;
      targetUser.markModified('preferences');
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed. Please review the highlighted fields.',
        errors,
      });
    }

    if (!targetUser.id) {
      targetUser.id = String(targetUser._id);
    }
    await targetUser.save();
    return res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      user: sanitizeUserProfile(targetUser),
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'An account with this phone number already exists.',
      });
    }
    return res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

export const changePassword = async (req: Request, res: Response) => {
  try {
    if (!isDBConnected && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. Password changes require persistent database connection.',
      });
    }
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required.',
      });
    }
    if (
      typeof newPassword !== 'string' ||
      newPassword.length < 8 ||
      !/[A-Za-z]/.test(newPassword) ||
      !/\d/.test(newPassword)
    ) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters and include both letters and numbers.',
      });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different from your current password.',
      });
    }

    const targetUser = await findAuthenticatedUser(req, true);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User profile not found.' });
    }

    if ((req as any).user?.isDemo === true || targetUser.isDemo === true) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: demo accounts cannot change passwords.',
      });
    }

    const isMatch = await bcrypt.compare(String(currentPassword), targetUser.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect.',
      });
    }

    if (!targetUser.id) {
      targetUser.id = String(targetUser._id);
    }
    targetUser.password = await bcrypt.hash(newPassword, 12);
    targetUser.tokenVersion = (targetUser.tokenVersion ?? 0) + 1;
    await targetUser.save();
    revokeUserSockets(String(targetUser._id));

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully. Other sessions have been signed out.',
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

export const listUsers = async (req: Request, res: Response) => {
  try {
    if (!isDBConnected && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. User directory requires persistent database connection.',
        users: [],
      });
    }
    const actorUser = await findAuthenticatedUser(req);
    const filter =
      (req as any).user?.isDemo === true || actorUser?.isDemo === true ? { isDemo: true } : {};
    const rows = await User.find(filter)
      .select(
        'id name email phone role plan farmName location emailVerified phoneVerified createdAt updatedAt'
      )
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const users = rows.map((u: any) => ({
      id: String(u.id || u._id),
      name: String(u.name || ''),
      email: String(u.email || ''),
      phone: String(u.phone || ''),
      role: String(u.role || 'farmer'),
      plan: String(u.plan || 'free'),
      farmName: String(u.farmName || ''),
      location: String(u.location || ''),
      emailVerified: Boolean(u.emailVerified),
      phoneVerified: Boolean(u.phoneVerified),
      isOwnerAdmin: isOwnerAdminEmail(u.email),
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));

    return res.status(200).json({
      success: true,
      count: users.length,
      users,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: safeErr(error, 'Internal server error.', 'auth'),
      users: [],
    });
  }
};

/**
 * POST /api/auth/recovery-codes/generate
 * Generates 8 one-time offline recovery codes (zero-cost alternative to paid email/SMS reset).
 * Only SHA-256 hashes are persisted; plaintext codes are returned once.
 */
export const generateRecoveryCodes = async (req: Request, res: Response) => {
  try {
    if (!isDBConnected && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. Recovery codes require persistent storage.',
      });
    }
    const targetUser = await findAuthenticatedUser(req);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User profile not found.' });
    }
    if ((req as any).user?.isDemo === true || targetUser.isDemo === true) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: demo accounts cannot generate recovery codes.',
      });
    }

    const codes = Array.from({ length: 8 }, () => generateOneTimeCode());
    targetUser.recoveryCodeHashes = codes.map((c) => hashRecoveryCode(normalizeRecoveryCode(c)));
    if (!targetUser.id) targetUser.id = String(targetUser._id);
    await targetUser.save();

    return res.status(200).json({
      success: true,
      count: codes.length,
      codes,
      message:
        'Save these 8 recovery codes safely now. Each code works once and will not be shown again.',
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

/**
 * POST /api/auth/users/:userId/issue-reset-code
 * Admin-assisted zero-cost password reset: issues a single-use 30-minute code for a user.
 * Only its SHA-256 hash is stored; share out-of-band (phone/WhatsApp/in person).
 */
export const issueAdminResetCode = async (req: Request, res: Response) => {
  try {
    if (!isDBConnected && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. Reset code issuance requires persistent storage.',
      });
    }
    const actor = (req as any).user;
    if (!isRealAdmin(actor)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: real administrator access required.',
      });
    }

    const rawUserId = req.params.userId;
    if (typeof rawUserId !== 'string' || !rawUserId.trim()) {
      return res.status(400).json({ success: false, message: 'Valid userId is required.' });
    }
    const cleanUserId = rawUserId.trim();
    const targetUser = await User.findOne({
      $or: [
        { id: { $eq: cleanUserId } },
        ...(mongoose.isValidObjectId(cleanUserId) ? [{ _id: { $eq: cleanUserId } }] : []),
      ],
    });
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    if (targetUser.isDemo) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: reset codes cannot be issued for demo accounts.',
      });
    }

    const code = generateOneTimeCode();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    targetUser.adminResetCodeHash = hashRecoveryCode(normalizeRecoveryCode(code));
    targetUser.adminResetCodeExpiresAt = expiresAt;
    if (!targetUser.id) targetUser.id = String(targetUser._id);
    await targetUser.save();

    try {
      await blockchain.addBlock('SECURITY_EVENT', {
        event: 'ADMIN_RESET_CODE_ISSUED',
        adminId: String(actor.id),
        targetUserId: String(targetUser.id),
        expiresAt: expiresAt.toISOString(),
      });
    } catch {
      // non-fatal audit notice
    }

    return res.status(200).json({
      success: true,
      code,
      expiresAt: expiresAt.toISOString(),
      message:
        'Single-use reset code created (valid for 30 minutes). Share it securely; it will not be shown again.',
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

/**
 * POST /api/auth/reset-with-code
 * Redeems either a user's offline one-time recovery code OR an admin-issued 30-minute reset code.
 * Zero email/SMS cost. Revokes all prior sessions on success.
 */
export const resetPasswordWithCode = async (req: Request, res: Response) => {
  try {
    if (!isDBConnected && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. Password reset requires persistent storage.',
      });
    }

    const { identifier, code, newPassword } = req.body || {};
    if (
      typeof identifier !== 'string' ||
      typeof code !== 'string' ||
      typeof newPassword !== 'string' ||
      !identifier.trim() ||
      !code.trim() ||
      !newPassword
    ) {
      return res.status(400).json({
        success: false,
        message: 'Email or phone number, recovery code, and new password are required.',
      });
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters and include both letters and numbers.',
      });
    }

    const rawId = identifier.trim();
    const cleanEmail = rawId.toLowerCase();
    const cleanPhone = normalizePhone(rawId);
    const resetAccountKey = cleanEmail || cleanPhone || rawId;

    const resetAttempt = resetCodeAttemptsMap.get(resetAccountKey);
    if (resetAttempt && resetAttempt.lockUntil > Date.now()) {
      const waitMinutes = Math.ceil((resetAttempt.lockUntil - Date.now()) / (60 * 1000));
      return res.status(429).json({
        success: false,
        message: `Too many invalid recovery code attempts. Please try again in ${waitMinutes} minute(s).`,
      });
    }

    const recordFailedResetAttempt = () => {
      const priorCount =
        resetAttempt && resetAttempt.lockUntil > 0 && resetAttempt.lockUntil <= Date.now()
          ? 0
          : resetAttempt?.count || 0;
      const current = priorCount + 1;
      resetCodeAttemptsMap.set(resetAccountKey, {
        count: current,
        lockUntil: current >= 5 ? Date.now() + 15 * 60 * 1000 : 0,
      });
    };

    const candidateHash = hashRecoveryCode(normalizeRecoveryCode(code));

    const user: any = await User.findOne({
      $or: [
        { email: { $eq: cleanEmail } },
        ...(cleanPhone ? [{ phone: { $eq: cleanPhone } }] : []),
        { phone: { $eq: rawId } },
      ],
    }).select('+recoveryCodeHashes +adminResetCodeHash +adminResetCodeExpiresAt');

    if (!user || user.isDemo) {
      recordFailedResetAttempt();
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired recovery code.',
      });
    }

    let usedAdminCode = false;
    let matchedIndex = -1;

    if (
      user.adminResetCodeHash &&
      user.adminResetCodeExpiresAt &&
      new Date(user.adminResetCodeExpiresAt).getTime() > Date.now() &&
      constantTimeHashEqual(candidateHash, String(user.adminResetCodeHash))
    ) {
      usedAdminCode = true;
    } else if (Array.isArray(user.recoveryCodeHashes)) {
      matchedIndex = user.recoveryCodeHashes.findIndex((h: string) =>
        constantTimeHashEqual(candidateHash, String(h))
      );
    }

    if (!usedAdminCode && matchedIndex === -1) {
      recordFailedResetAttempt();
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired recovery code.',
      });
    }

    resetCodeAttemptsMap.delete(resetAccountKey);

    if (usedAdminCode) {
      user.adminResetCodeHash = undefined;
      user.adminResetCodeExpiresAt = undefined;
    } else {
      user.recoveryCodeHashes.splice(matchedIndex, 1);
      user.markModified('recoveryCodeHashes');
    }

    user.password = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    if (!user.id) user.id = String(user._id);
    await user.save();
    revokeUserSockets(String(user._id));

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully. Please sign in with your new password.',
      remainingRecoveryCodes: Array.isArray(user.recoveryCodeHashes)
        ? user.recoveryCodeHashes.length
        : 0,
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(error, 'Internal server error.', 'auth') });
  }
};

export const logout = async (req: Request, res: Response) => {
  try {
    const rawToken = extractAuthToken(req);
    if (
      rawToken &&
      (isDBConnected || mongoose.connection.readyState === 1 || User.db?.readyState === 1)
    ) {
      const decoded = jwt.verify(rawToken, JWT_SECRET, { algorithms: ['HS256'] }) as any;
      if (
        decoded?.scope !== 'socket' &&
        decoded?.id &&
        mongoose.isValidObjectId(String(decoded.id))
      ) {
        await User.updateOne({ _id: decoded.id }, { $inc: { tokenVersion: 1 } });
        revokeUserSockets(String(decoded.id));
      }
    }
  } catch {
    // Still return success if token is already invalid/expired on client logout
  }
  if (typeof res.clearCookie === 'function') {
    res.clearCookie(AUTH_COOKIE_NAME, cookieOptions());
  }
  return res.json({
    success: true,
    message: 'Successfully logged out. Session revoked.',
  });
};
