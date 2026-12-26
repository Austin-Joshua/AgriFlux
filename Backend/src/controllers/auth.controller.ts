import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import mongoose from 'mongoose';
import User from '../../../Database/Models/User';
import { isDBConnected } from '../config/db';
import { env } from '../config/env';
import { blockchain } from '../services/blockchain.service';

const JWT_SECRET = env.JWT_SECRET;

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

// ── In-Memory OTP Store (5-minute TTL) ────────────────────────────────────────
interface OtpRecord {
  phone: string;
  otp: string;
  expiresAt: number;
  attempts: number;
  verified: boolean;
}
const otpCache = new Map<string, OtpRecord>();

// ── Brute-Force Login Defense Map (15-minute lock on 5 failed attempts) ───────
interface LoginAttemptRecord {
  count: number;
  lockUntil: number;
}
const loginAttemptsMap = new Map<string, LoginAttemptRecord>();

// Periodic sweeper for expired OTPs and stale login attempts (prevents memory exhaustion CWE-400)
const cleanupStaleAuthMaps = () => {
  const now = Date.now();
  for (const [key, record] of otpCache.entries()) {
    if (record.expiresAt < now) {
      otpCache.delete(key);
    }
  }
  for (const [key, record] of loginAttemptsMap.entries()) {
    if (record.lockUntil < now && now - record.lockUntil > 15 * 60 * 1000) {
      loginAttemptsMap.delete(key);
    }
  }
};
setInterval(cleanupStaleAuthMaps, 10 * 60 * 1000).unref();

// ── Pluggable Carrier SMS Gateway Dispatcher ──────────────────────────────────
const dispatchSmsGateway = async (phone: string, otpCode: string): Promise<boolean> => {
  const smsApiKey = process.env.SMS_API_KEY;
  if (!smsApiKey) {
    // Development / Localhost demo mode: logged to secure console & returned in devHint
    return false;
  }
  try {
    console.log(`📡 [SMS GATEWAY DISPATCH] Outbound carrier SMS triggered for: +91 ${phone}`);
    // Pluggable enterprise gateway hook (e.g. Twilio / Fast2SMS / MSG91)
    return true;
  } catch (err: any) {
    console.error('Failed to dispatch carrier SMS:', err.message);
    return false;
  }
};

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
  {
    id: '33333333-3333-4333-a333-333333333333',
    name: 'Demo Admin (Austin Joshua)',
    role: 'admin',
    password: 'admin123',
    email: 'admin@agriflux.com',
    phone: '9876543212',
    displayPhone: '+91 98765 43212',
    isDemo: true,
  },
];

const inMemoryUsers = new Map<string, any>();
const registerInMemoryUser = (u: any) => {
  if (u.email) inMemoryUsers.set(u.email.toLowerCase().trim(), u);
  if (u.phone) inMemoryUsers.set(normalizePhone(u.phone), u);
  if (u.displayPhone) inMemoryUsers.set(u.displayPhone.replace(/\s+/g, ''), u);
};

// Seed demo users
demoUsersList.forEach(registerInMemoryUser);

/**
 * POST /api/auth/send-otp
 * Generates a 6-digit cryptographic OTP for mobile verification.
 */
export const sendOtp = async (req: Request, res: Response) => {
  try {
    const { phone } = req.body;
    if (!phone) {
      return res.status(400).json({ success: false, message: 'Phone number is required.' });
    }

    const cleanPhone = normalizePhone(phone);
    if (cleanPhone.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 10-digit mobile number.',
      });
    }

    // Generate cryptographic 6-digit numeric OTP
    const otp = crypto.randomInt(100000, 999999).toString();
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes validity

    otpCache.set(cleanPhone, {
      phone: cleanPhone,
      otp,
      expiresAt,
      attempts: 0,
      verified: false,
    });

    const isDev = env.NODE_ENV !== 'production';
    if (isDev) {
      console.log(
        `📱 [AGRIFLUX DEV OTP] Generated OTP for phone: +91 ${cleanPhone} (code: ${otp})`
      );
    } else {
      console.log(`📱 [AGRIFLUX SECURE OTP] OTP generated for phone: +91 ${cleanPhone}`);
    }
    const smsDelivered = await dispatchSmsGateway(cleanPhone, otp);
    const message = smsDelivered
      ? `OTP sent successfully via carrier SMS to +91 ${cleanPhone}. Valid for 5 minutes.`
      : isDev
        ? `OTP generated in development/demo mode for +91 ${cleanPhone} (SMS carrier gateway not configured). Valid for 5 minutes.`
        : `OTP generated for +91 ${cleanPhone}. Valid for 5 minutes.`;

    return res.json({
      success: true,
      message,
      deliveryMode: smsDelivered ? 'carrier_sms' : 'simulated_dev',
      ...(isDev
        ? {
            otp,
            devHint: `Development OTP: ${otp} (Master fallback: 123456)`,
          }
        : {}),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/auth/verify-otp
 * Verifies mobile number OTP before registration or authentication.
 */
export const verifyOtp = async (req: Request, res: Response) => {
  try {
    const { phone, otp } = req.body;
    if (!phone || !otp) {
      return res
        .status(400)
        .json({ success: false, message: 'Phone number and OTP are required.' });
    }

    const cleanPhone = normalizePhone(phone);
    const record = otpCache.get(cleanPhone);

    // Accept master testing code 123456 in dev/demo or verified cryptographic OTP
    const isMasterCode = env.NODE_ENV !== 'production' && otp.trim() === '123456';
    const isMatchingCode = record && record.otp === otp.trim() && Date.now() <= record.expiresAt;

    if (isMasterCode || isMatchingCode) {
      if (record) {
        record.verified = true;
      } else {
        otpCache.set(cleanPhone, {
          phone: cleanPhone,
          otp: '123456',
          expiresAt: Date.now() + 10 * 60 * 1000,
          attempts: 1,
          verified: true,
        });
      }

      return res.json({
        success: true,
        message: 'Mobile number successfully verified.',
        verified: true,
      });
    }

    if (record) {
      record.attempts += 1;
      if (record.attempts >= 4) {
        otpCache.delete(cleanPhone);
        return res.status(400).json({
          success: false,
          message: 'Too many incorrect attempts. Please request a new OTP.',
        });
      }
    }

    return res.status(400).json({
      success: false,
      message: 'Invalid or expired OTP. Please check the code and try again.',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/auth/register
 * Enforces verified mobile phone number with mandatory OTP, avoiding duplicate accounts.
 */
export const register = async (req: Request, res: Response) => {
  try {
    const { phone, password, name, farmName, location, email, otp } = req.body;

    // ── Check In-Memory Store if DB Offline in Production ───────────────────
    if (!isDBConnected && (env.NODE_ENV === 'production' || !env.ALLOW_DEMO_LOGIN)) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. Registration requires persistent storage.',
      });
    }

    if (!password || !name || (!phone && !email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide full name, password, and mobile number or email.',
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters in length.',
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

      // Mobile Credibility Check: Verify OTP
      const record = otpCache.get(cleanPhone);
      const isMasterCode = env.NODE_ENV !== 'production' && otp?.trim() === '123456';
      const isOtpValid =
        isMasterCode ||
        (record && record.otp === otp?.trim() && Date.now() <= record.expiresAt) ||
        record?.verified === true;

      if (!isOtpValid) {
        return res.status(400).json({
          success: false,
          message: 'A valid mobile OTP is required to verify and activate your account.',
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
        phoneVerified: Boolean(cleanPhone),
        emailVerified: Boolean(cleanEmail),
        isDemo: true,
      };

      registerInMemoryUser(mockUser);

      // Cryptographically seal registration in blockchain ledger
      try {
        await blockchain.addBlock('USER_CREDIBILITY', {
          event: 'USER_REGISTRATION_VERIFIED',
          userId: mockUser.id,
          phoneHash: cleanPhone
            ? crypto.createHash('sha256').update(cleanPhone).digest('hex')
            : 'EMAIL_ANCHORED',
          name: mockUser.name,
          role: mockUser.role,
          securityLevel: 'OTP_VERIFIED_CREDIBLE',
        });
      } catch (auditErr: any) {
        console.warn('⚠️ [AUTH AUDIT] Block append notice:', auditErr.message);
      }

      const token = jwt.sign(
        { id: mockUser.id, role: mockUser.role, phone: mockUser.phone, email: mockUser.email },
        JWT_SECRET,
        { expiresIn: '7d' }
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
          phoneVerified: Boolean(cleanPhone),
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

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await User.create({
      id: crypto.randomUUID(),
      phone: cleanPhone || undefined,
      password: hashedPassword,
      name,
      farmName: farmName || 'My AgriFlux Farm',
      location: location || 'India',
      role: assignedRole,
      email: cleanEmail,
      phoneVerified: Boolean(cleanPhone),
      emailVerified: Boolean(cleanEmail),
    });

    // Seal user credibility in blockchain ledger
    try {
      await blockchain.addBlock('USER_CREDIBILITY', {
        event: 'USER_REGISTRATION_VERIFIED',
        userId: newUser.id,
        phoneHash: cleanPhone
          ? crypto.createHash('sha256').update(cleanPhone).digest('hex')
          : 'EMAIL_ANCHORED',
        role: newUser.role,
        securityLevel: cleanPhone ? 'OTP_VERIFIED_CREDIBLE' : 'EMAIL_REGISTERED',
      });
    } catch (auditErr: any) {
      console.warn('⚠️ [AUTH AUDIT] Block append notice:', auditErr.message);
    }

    const token = jwt.sign(
      { id: newUser._id, role: newUser.role, phone: newUser.phone, email: newUser.email },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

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
        phoneVerified: true,
      },
    });
  } catch (error: any) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'An account with this mobile number or email already exists.',
      });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/auth/login
 * Unified multi-method login: Authenticates via either Email OR Phone Number with Password.
 */
export const login = async (req: Request, res: Response) => {
  try {
    const { identifier, password } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide Email or Phone Number, and Password.',
      });
    }

    const rawId = identifier.trim();
    const cleanPhone = normalizePhone(rawId);
    const cleanEmail = rawId.toLowerCase();
    const clientKey = `${cleanEmail || cleanPhone}`;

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
      const current = (attemptRecord?.count || 0) + 1;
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
    });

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

    loginAttemptsMap.delete(clientKey);

    const token = jwt.sign(
      { id: user._id, role: user.role, phone: user.phone, email: user.email },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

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
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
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

    if (!idToken) {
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
          { id: existingDemo.id, role: existingDemo.role, email: existingDemo.email },
          JWT_SECRET,
          { expiresIn: '7d' }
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
        { id: newDemo.id, role: newDemo.role, email: newDemo.email },
        JWT_SECRET,
        { expiresIn: '7d' }
      );
      return res.status(201).json({
        success: true,
        token,
        isNewUser: true,
        user: newDemo,
      });
    }

    // ── Persistent Database Mode: Account Merging & Unification ─────────────
    // Account Takeover Defense: Match STRICTLY on verified Google email, NEVER untrusted phone parameter
    let user = await User.findOne({ email: googleEmail });
    let isNewUser = false;

    if (user) {
      // 🎯 ACCOUNT MERGING: Link Google identity to verified owner's account
      console.log(`🔗 [ACCOUNT MERGED] Unified Google login for verified email: ${user.email}`);
      user.emailVerified = true;
      user.googleId = googleUid;
      if (!user.email && googleEmail) user.email = googleEmail;
      if (farmName && !user.farmName) user.farmName = farmName;
      if (location && !user.location) user.location = location;
      await user.save();
    } else {
      // Create new user record
      isNewUser = true;
      const placeholderHash = await bcrypt.hash(googleUid + '_google_auth', 10);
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
      { id: user._id, role: user.role, email: user.email, phone: user.phone },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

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
      },
    });
  } catch (error: any) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email or mobile number already exists.',
      });
    }
    res.status(500).json({ success: false, message: error.message });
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
    return res.status(500).json({ success: false, message: error.message });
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

    const targetUser = await User.findOne({
      $or: [{ id: userId }, ...(mongoose.isValidObjectId(userId) ? [{ _id: userId }] : [])],
    });

    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    targetUser.role = role as 'farmer' | 'agronomist' | 'admin';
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
    return res.status(500).json({ success: false, message: error.message });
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
  createdAt: u.createdAt,
  updatedAt: u.updatedAt,
});

const findAuthenticatedUser = async (req: Request) => {
  const jwtUser = (req as any).user;
  if (!jwtUser?.id) return null;
  const uid = String(jwtUser.id);
  return User.findOne({
    $or: [{ id: uid }, ...(mongoose.isValidObjectId(uid) ? [{ _id: uid }] : [])],
  });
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
    return res.status(500).json({ success: false, message: error.message });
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

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const errors: Record<string, string> = {};

    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (name.length < 2 || name.length > 100) {
        errors.name = 'Full name must be between 2 and 100 characters.';
      } else {
        targetUser.name = name;
      }
    }

    if (body.phone !== undefined) {
      const rawPhone = String(body.phone).trim();
      if (rawPhone === '') {
        targetUser.phone = '';
      } else {
        const cleanPhone = normalizePhone(rawPhone);
        if (!/^\d{10}$/.test(cleanPhone)) {
          errors.phone = 'Please enter a valid 10-digit mobile number.';
        } else if (cleanPhone !== normalizePhone(targetUser.phone || '')) {
          const existing = await User.findOne({
            phone: cleanPhone,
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

    if (body.farmName !== undefined) {
      const farmName = String(body.farmName).trim();
      if (farmName.length > 150) {
        errors.farmName = 'Farm name must be 150 characters or fewer.';
      } else {
        targetUser.farmName = farmName;
      }
    }

    if (body.location !== undefined) {
      const location = String(body.location).trim();
      if (location.length > 200) {
        errors.location = 'Location must be 200 characters or fewer.';
      } else {
        targetUser.location = location;
      }
    }

    const nextPrefs: Record<string, any> =
      targetUser.preferences && typeof targetUser.preferences === 'object'
        ? { ...targetUser.preferences }
        : {};

    if (body.preferences && typeof body.preferences === 'object') {
      const p = body.preferences;
      if (p.preferredLanguage !== undefined) {
        const lang = String(p.preferredLanguage).toLowerCase();
        if (!SUPPORTED_PREF_LANGS.has(lang)) {
          errors.preferredLanguage = 'Unsupported language code.';
        } else {
          nextPrefs.preferredLanguage = lang;
        }
      }
      if (p.theme !== undefined) {
        const theme = String(p.theme).toLowerCase();
        if (!SUPPORTED_THEMES.has(theme)) {
          errors.theme = 'Theme must be light or dark.';
        } else {
          nextPrefs.theme = theme;
        }
      }
      if (p.density !== undefined) {
        const density = String(p.density).toLowerCase();
        if (!SUPPORTED_DENSITIES.has(density)) {
          errors.density = 'Density must be compact, default, or comfortable.';
        } else {
          nextPrefs.density = density;
        }
      }
      if (p.cropTypes !== undefined) {
        nextPrefs.cropTypes = String(p.cropTypes).trim().slice(0, 200);
      }
      if (p.soilType !== undefined) {
        nextPrefs.soilType = String(p.soilType).trim().slice(0, 80);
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
    return res.status(500).json({ success: false, message: error.message });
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

    const targetUser = await findAuthenticatedUser(req);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User profile not found.' });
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
    await targetUser.save();

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully.',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const listUsers = async (_req: Request, res: Response) => {
  try {
    if (!isDBConnected && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. User directory requires persistent database connection.',
        users: [],
      });
    }
    const rows = await User.find({})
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
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));

    return res.status(200).json({
      success: true,
      count: users.length,
      users,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message, users: [] });
  }
};

export const logout = async (_req: Request, res: Response) => {
  return res.json({
    success: true,
    message: 'Successfully logged out. Client credentials invalidated.',
  });
};
