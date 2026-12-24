import { Router } from 'express';
import * as farmController from '../controllers/farm.controller';
import { auth } from '../middleware/auth';

const router = Router();

// All farm, field, and device endpoints require JWT authentication
router.use(auth);

// Farms
router.post('/', farmController.createFarm);
router.get('/', farmController.listFarms);
router.get('/fields/:fieldId', farmController.getFieldDetails);
router.patch('/fields/:fieldId', farmController.updateField);
router.post('/fields/:fieldId/verify', farmController.verifyField);

// Devices (specific paths before :farmId param)
router.get('/devices/:deviceId/status', farmController.getDeviceStatus);
router.post('/devices/:deviceId/revoke', farmController.revokeDevice);
router.post('/devices/:deviceId/rotate-token', farmController.rotateDeviceToken);

// Farm details & nested resources
router.get('/:farmId', farmController.getFarmDetails);
router.patch('/:farmId', farmController.updateFarm);
router.post('/:farmId/fields', farmController.createField);
router.get('/:farmId/fields', farmController.listFields);
router.post('/:farmId/devices', farmController.registerDevice);
router.get('/:farmId/devices', farmController.listDevices);

export default router;
