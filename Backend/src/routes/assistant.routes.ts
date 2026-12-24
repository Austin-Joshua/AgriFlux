import { Router } from 'express';
import * as assistantController from '../controllers/assistant.controller';
import { auth } from '../middleware/auth';

const router = Router();

// All assistant endpoints require JWT authentication
router.use(auth);

router.get('/status', assistantController.getStatus);
router.post('/chat', assistantController.postChat);
router.get('/conversations', assistantController.getConversations);
router.get('/conversations/:conversationId', assistantController.getConversationById);

export default router;
