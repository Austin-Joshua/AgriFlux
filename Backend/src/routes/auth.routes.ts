import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as authController from '../controllers/auth.controller';
import { auth, requireRole } from '../middleware/auth';
import { env } from '../config/env';

const router = Router();

// Password & verification rate limiter (lenient in development, strict in production)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 10 : 200,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again in 15 minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Social login rate limiter
const socialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 30 : 200,
  message: { success: false, message: 'Too many social login attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Short-lived WebSocket handshake token limiter
const socketTokenLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 60 : 500,
  message: { success: false, message: 'Too many socket token requests. Please retry shortly.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Core Authentication Endpoints
router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.post('/social-login', socialLimiter, authController.socialLogin);
router.post('/forgot-password', authLimiter, authController.forgotPassword);
router.post('/reset-with-code', authLimiter, authController.resetPasswordWithCode);
router.post('/logout', authController.logout);

// Authenticated User Profile & Security Endpoints
router.get('/me', auth, authController.getMe);
router.post('/socket-token', socketTokenLimiter, auth, authController.issueSocketToken);
router.patch('/profile', auth, authController.updateProfile);
router.post('/change-password', auth, authController.changePassword);
router.post('/recovery-codes/generate', auth, authController.generateRecoveryCodes);

// Administrative user directory, role elevation & assisted reset code: strictly non-demo admin
router.get('/users', auth, requireRole('admin'), authController.listUsers);
router.patch('/users/:userId/role', auth, requireRole('admin'), authController.updateUserRole);
router.post(
  '/users/:userId/issue-reset-code',
  auth,
  requireRole('admin'),
  authController.issueAdminResetCode
);

export default router;
