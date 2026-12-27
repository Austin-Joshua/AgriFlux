import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import * as marketplaceController from '../controllers/marketplace.controller';
import { auth, requireRole } from '../middleware/auth';
import { env } from '../config/env';

const router = Router();

const enquiryLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 30 : 300,
  keyGenerator: (req) => {
    const uid = (req as any).user?.id;
    return uid ? `user:${uid}` : ipKeyGenerator(req.ip || 'unknown');
  },
  message: {
    success: false,
    message: 'Too many marketplace enquiries. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Public discovery (read-only, active listings only, privacy-safe)
router.get('/listings', marketplaceController.listMarketplaceListings);
router.get('/listings/:id', marketplaceController.getMarketplaceListingById);

// Authenticated seller & buyer operations
router.use(auth);
router.get('/my-listings', marketplaceController.getMyMarketplaceListings);
router.post('/listings', marketplaceController.createMarketplaceListing);
router.patch('/listings/:id', marketplaceController.updateMarketplaceListing);
router.post('/listings/:id/archive', marketplaceController.archiveMarketplaceListing);
router.patch(
  '/listings/:id/moderation',
  requireRole('admin'),
  marketplaceController.moderateMarketplaceListing
);

router.post('/enquiries', enquiryLimiter, marketplaceController.createEnquiry);
router.get('/enquiries', marketplaceController.listEnquiries);
router.patch('/enquiries/:id/status', marketplaceController.updateEnquiryStatus);
router.post('/enquiries/:id/record-expense', marketplaceController.recordEnquiryExpense);

export default router;
