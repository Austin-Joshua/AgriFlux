import { Request, Response } from 'express';
import {
  AssistantLanguage,
  chatWithAssistant,
  getAssistantProviderStatus,
  getUserConversation,
  listUserConversations,
} from '../services/assistant.service';
import { safeErr } from '../utils/errors';

export const getStatus = async (_req: Request, res: Response) => {
  try {
    const status = await getAssistantProviderStatus();
    return res.status(200).json({ success: true, ...status });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'assistant') });
  }
};

export const postChat = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!user?.id) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const { message, conversationId, fieldId, language } = req.body || {};
    const validLangs: AssistantLanguage[] = ['en', 'ta', 'hi', 'te', 'kn', 'ml'];
    const selectedLang: AssistantLanguage = validLangs.includes(language) ? language : 'en';

    const result = await chatWithAssistant(user, {
      message,
      conversationId: typeof conversationId === 'string' ? conversationId : undefined,
      fieldId: typeof fieldId === 'string' && fieldId.trim() ? fieldId.trim() : undefined,
      language: selectedLang,
    });

    const httpStatus = result.status === 'ok' ? 200 : result.status === 'timeout' ? 504 : 503;

    return res.status(httpStatus).json({
      success: result.status === 'ok',
      ...result,
    });
  } catch (err: any) {
    const status = err.statusCode || 500;
    return res.status(status).json({
      success: false,
      message:
        status >= 500
          ? safeErr(err, 'Assistant request failed.', 'assistant')
          : err.message || 'Assistant request failed.',
    });
  }
};

export const getConversations = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!user?.id) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    const list = await listUserConversations(user.id);
    return res.status(200).json({ success: true, count: list.length, data: list });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'assistant') });
  }
};

export const getConversationById = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!user?.id) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    const conv = await getUserConversation(user.id, String(req.params.conversationId));
    if (!conv) {
      return res.status(404).json({ success: false, message: 'Conversation not found.' });
    }
    return res.status(200).json({ success: true, data: conv });
  } catch (err: any) {
    const status = err.statusCode || 500;
    return res.status(status).json({
      success: false,
      message:
        status >= 500
          ? safeErr(err, 'Internal server error.', 'assistant')
          : err.message || 'Request failed.',
    });
  }
};
