import { Router } from 'express';
import * as opsController from '../controllers/operations.controller';
import { auth } from '../middleware/auth';

const router = Router();

router.use(auth);

router.get('/overview', opsController.getOperationsOverview);

router.get('/cycles', opsController.listCycles);
router.post('/cycles', opsController.createCycle);
router.patch('/cycles/:cycleId', opsController.updateCycle);
router.post('/cycles/:cycleId/growth-stage', opsController.recordGrowthStage);

router.get('/activities', opsController.listActivities);
router.post('/activities', opsController.createActivity);
router.patch('/activities/:activityId', opsController.updateActivity);
router.delete('/activities/:activityId', opsController.deleteActivity);

export default router;
