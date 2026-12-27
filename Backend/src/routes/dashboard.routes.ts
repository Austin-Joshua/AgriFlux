import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import * as dashboardController from '../controllers/dashboard.controller';
import { auth } from '../middleware/auth';
import { env } from '../config/env';

const router = Router();

const alertSyncLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 20 : 200,
  keyGenerator: (req) => {
    const uid = (req as any).user?.id;
    return uid ? `user:${uid}` : ipKeyGenerator(req.ip || 'unknown');
  },
  message: {
    success: false,
    message: 'Too many alert sync requests. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(auth);

router.get('/overview', dashboardController.getDashboardOverview);
router.get('/alerts', dashboardController.listAlerts);
router.post('/alerts/sync', alertSyncLimiter, dashboardController.syncAlerts);
router.post('/alerts/read-all', dashboardController.markAllAlertsRead);
router.patch('/alerts/:alertId/read', dashboardController.markAlertRead);
router.patch('/alerts/:alertId/dismiss', dashboardController.dismissAlert);

export default router;
