import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import * as diseaseController from '../controllers/disease.controller';
import { auth } from '../middleware/auth';
import { env } from '../config/env';

const router = Router();

const predictLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 15 : 200,
  keyGenerator: (req) => {
    const uid = (req as any).user?.id;
    return uid ? `user:${uid}` : ipKeyGenerator(req.ip || 'unknown');
  },
  message: {
    success: false,
    message: 'Too many disease scan requests. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(auth);

router.get('/status', diseaseController.getDiseaseServiceStatus);
router.post('/predict', predictLimiter, diseaseController.predictDisease);
router.get('/history', diseaseController.getDiseaseHistory);
router.get('/advisory/:diseaseClass', diseaseController.getDiseaseAdvisoryByClass);

export default router;
