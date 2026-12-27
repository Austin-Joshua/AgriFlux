import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import * as reportController from '../controllers/report.controller';
import { auth } from '../middleware/auth';
import { env } from '../config/env';

const router = Router();

const reportGenerateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 20 : 200,
  keyGenerator: (req) => {
    const uid = (req as any).user?.id;
    return uid ? `user:${uid}` : ipKeyGenerator(req.ip || 'unknown');
  },
  message: {
    success: false,
    message: 'Too many report generation requests. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(auth);

router.get('/history', reportController.listReportHistory);
router.get('/:reportId', reportController.getReportById);
router.get('/:reportId/pdf', reportController.downloadReportPdf);
router.post('/preview', reportController.previewReport);
router.post('/generate', reportGenerateLimiter, reportController.generateAndSaveReport);

export default router;
