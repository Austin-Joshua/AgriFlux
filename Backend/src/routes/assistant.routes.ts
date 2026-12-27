import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import * as assistantController from '../controllers/assistant.controller';
import { auth } from '../middleware/auth';
import { env } from '../config/env';

const router = Router();

const chatLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 30 : 300,
  keyGenerator: (req) => {
    const uid = (req as any).user?.id;
    return uid ? `user:${uid}` : ipKeyGenerator(req.ip || 'unknown');
  },
  message: {
    success: false,
    message: 'Too many assistant messages. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// All assistant endpoints require JWT authentication
router.use(auth);

router.get('/status', assistantController.getStatus);
router.post('/chat', chatLimiter, assistantController.postChat);
router.get('/conversations', assistantController.getConversations);
router.get('/conversations/:conversationId', assistantController.getConversationById);

export default router;
