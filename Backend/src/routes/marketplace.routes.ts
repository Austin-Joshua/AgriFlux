import { Router } from 'express';
import * as marketplaceController from '../controllers/marketplace.controller';
import { auth } from '../middleware/auth';

const router = Router();

// Public discovery (read-only, active listings only, privacy-safe)
router.get('/listings', marketplaceController.listMarketplaceListings);
router.get('/listings/:id', marketplaceController.getMarketplaceListingById);

// Authenticated seller & buyer operations
router.use(auth);
router.get('/my-listings', marketplaceController.getMyMarketplaceListings);
router.post('/listings', marketplaceController.createMarketplaceListing);
router.patch('/listings/:id', marketplaceController.updateMarketplaceListing);
router.post('/listings/:id/archive', marketplaceController.archiveMarketplaceListing);
router.patch('/listings/:id/moderation', marketplaceController.moderateMarketplaceListing);

router.post('/enquiries', marketplaceController.createEnquiry);
router.get('/enquiries', marketplaceController.listEnquiries);
router.patch('/enquiries/:id/status', marketplaceController.updateEnquiryStatus);
router.post('/enquiries/:id/record-expense', marketplaceController.recordEnquiryExpense);

export default router;
