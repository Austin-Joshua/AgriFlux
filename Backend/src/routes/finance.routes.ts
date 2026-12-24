import { Router } from 'express';
import * as financeController from '../controllers/finance.controller';
import { auth } from '../middleware/auth';

const router = Router();
router.use(auth);

router.get('/summary', financeController.getFinanceSummary);
router.post('/expenses', financeController.createExpense);
router.post('/revenues', financeController.createRevenue);
router.post('/inventory', financeController.createInventoryItem);
router.post('/inventory/:itemId/movements', financeController.recordStockMovement);

export default router;
