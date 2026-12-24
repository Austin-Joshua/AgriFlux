import { Router } from 'express';
import * as reportController from '../controllers/report.controller';
import { auth } from '../middleware/auth';

const router = Router();

router.use(auth);

router.get('/history', reportController.listReportHistory);
router.get('/:reportId', reportController.getReportById);
router.get('/:reportId/pdf', reportController.downloadReportPdf);
router.post('/preview', reportController.previewReport);
router.post('/generate', reportController.generateAndSaveReport);

export default router;
