import { Router } from 'express';
import * as dashboardController from '../controllers/dashboard.controller';
import { auth } from '../middleware/auth';

const router = Router();

router.use(auth);

router.get('/overview', dashboardController.getDashboardOverview);
router.get('/alerts', dashboardController.listAlerts);
router.post('/alerts/sync', dashboardController.syncAlerts);
router.post('/alerts/read-all', dashboardController.markAllAlertsRead);
router.patch('/alerts/:alertId/read', dashboardController.markAlertRead);
router.patch('/alerts/:alertId/dismiss', dashboardController.dismissAlert);

export default router;
