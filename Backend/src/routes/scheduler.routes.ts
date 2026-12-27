import { Router } from 'express';
import * as schedulerController from '../controllers/scheduler.controller';
import { auth, requireRole } from '../middleware/auth';

const router = Router();
router.use(auth);

router.get('/health', requireRole('admin'), schedulerController.getSchedulerHealth);
router.post('/run-now', requireRole('admin'), schedulerController.runSchedulerNow);
router.get('/jobs', schedulerController.listSchedules);
router.post('/jobs', schedulerController.createSchedule);
router.patch('/jobs/:id', schedulerController.updateSchedule);
router.post('/jobs/:id/cancel', schedulerController.cancelSchedule);

export default router;
