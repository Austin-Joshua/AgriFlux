import { Router } from 'express';
import * as schedulerController from '../controllers/scheduler.controller';
import { auth } from '../middleware/auth';

const router = Router();
router.use(auth);

router.get('/health', schedulerController.getSchedulerHealth);
router.post('/run-now', schedulerController.runSchedulerNow);
router.get('/jobs', schedulerController.listSchedules);
router.post('/jobs', schedulerController.createSchedule);
router.patch('/jobs/:id', schedulerController.updateSchedule);
router.post('/jobs/:id/cancel', schedulerController.cancelSchedule);

export default router;
