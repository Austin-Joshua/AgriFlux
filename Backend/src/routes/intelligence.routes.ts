import { Router } from 'express';
import * as intelligenceController from '../controllers/intelligence.controller';
import { auth, requireRole } from '../middleware/auth';

const router = Router();

router.use(auth);

router.get('/overview', intelligenceController.getIntelligenceOverview);
router.get('/models', requireRole('admin'), intelligenceController.getModelsReadiness);
router.get('/assessments', intelligenceController.getPredictionHistory);
router.post('/evaluate', intelligenceController.evaluateAndPersistRisks);

export default router;
