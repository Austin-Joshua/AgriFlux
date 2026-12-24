import { Router } from 'express';
import * as diseaseController from '../controllers/disease.controller';
import { auth } from '../middleware/auth';

const router = Router();

router.use(auth);

router.get('/status', diseaseController.getDiseaseServiceStatus);
router.post('/predict', diseaseController.predictDisease);
router.get('/history', diseaseController.getDiseaseHistory);
router.get('/advisory/:diseaseClass', diseaseController.getDiseaseAdvisoryByClass);

export default router;
