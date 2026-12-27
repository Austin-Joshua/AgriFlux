import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as integrationController from '../controllers/integration.controller';
import { env } from '../config/env';

const router = Router();

const integrationLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 60 : 500,
  message: { success: false, message: 'Too many integration requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Route: GET /api/integration/status
 * Access: Public/Semi-Private (Returns authorization status info)
 */
router.get('/status', integrationController.getIntegrationStatus);

/**
 * Route: GET /api/integration/farmer-stats/:identifier
 * Access: Private (Requires X-Integration-Key header)
 */
router.get('/farmer-stats/:identifier', integrationLimiter, integrationController.getFarmerStats);

export default router;
