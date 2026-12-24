import { Router } from 'express';
import * as equipmentController from '../controllers/equipment.controller';
import { auth } from '../middleware/auth';

const router = Router();

// Public discovery (read-only, active listings only, privacy-safe)
router.get('/listings', equipmentController.listEquipmentListings);
router.get('/listings/:id', equipmentController.getEquipmentById);

// Authenticated owner & renter operations
router.use(auth);
router.get('/my-listings', equipmentController.getMyEquipmentListings);
router.post('/listings', equipmentController.createEquipmentListing);
router.patch('/listings/:id', equipmentController.updateEquipmentListing);
router.post('/listings/:id/unavailable', equipmentController.markEquipmentUnavailable);

router.post('/rental-requests', equipmentController.createRentalRequest);
router.get('/rental-requests', equipmentController.listRentalRequests);
router.patch('/rental-requests/:id/status', equipmentController.updateRentalRequestStatus);
router.post('/rental-requests/:id/record-expense', equipmentController.recordRentalExpense);

export default router;
