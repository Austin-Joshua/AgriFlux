import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import * as equipmentController from '../controllers/equipment.controller';
import { auth } from '../middleware/auth';
import { env } from '../config/env';

const router = Router();

const rentalRequestLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 30 : 300,
  keyGenerator: (req) => {
    const uid = (req as any).user?.id;
    return uid ? `user:${uid}` : ipKeyGenerator(req.ip || 'unknown');
  },
  message: {
    success: false,
    message: 'Too many rental requests. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Public discovery (read-only, active listings only, privacy-safe)
router.get('/listings', equipmentController.listEquipmentListings);
router.get('/listings/:id', equipmentController.getEquipmentById);

// Authenticated owner & renter operations
router.use(auth);
router.get('/my-listings', equipmentController.getMyEquipmentListings);
router.post('/listings', equipmentController.createEquipmentListing);
router.patch('/listings/:id', equipmentController.updateEquipmentListing);
router.post('/listings/:id/unavailable', equipmentController.markEquipmentUnavailable);

router.post('/rental-requests', rentalRequestLimiter, equipmentController.createRentalRequest);
router.get('/rental-requests', equipmentController.listRentalRequests);
router.patch('/rental-requests/:id/status', equipmentController.updateRentalRequestStatus);
router.post('/rental-requests/:id/record-expense', equipmentController.recordRentalExpense);

export default router;
