import { Router, Request, Response } from 'express';
import {
  retrieveAgriculturalKnowledge,
  VERIFIED_AGRI_CORPUS,
} from '../services/assistant-knowledge';

const router = Router();

/**
 * GET /api/knowledge
 * Public/authenticated read-only endpoint returning real verified agricultural guides (TNAU / FAO / ICAR).
 * Never fabricates experts, availability, or dosages.
 */
router.get('/', (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const data = q
    ? retrieveAgriculturalKnowledge(q, { topK: 10 }).map((d) => ({
        id: d.id,
        title: d.title,
        source: d.publisher,
        url: d.url,
        content: d.snippet,
        crop: d.crop,
        region: d.region,
        date: d.date,
        tags: [],
      }))
    : VERIFIED_AGRI_CORPUS.map((d) => ({
        id: d.id,
        title: d.title,
        source: d.publisher,
        url: d.url,
        content: d.content,
        crop: d.crop,
        region: d.region,
        date: d.date,
        tags: d.keywords,
      }));
  return res.status(200).json({
    success: true,
    count: data.length,
    data,
  });
});

export default router;
