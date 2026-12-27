import { Request, Response } from 'express';
import mongoose from 'mongoose';
import PredictionRecord from '../../../Database/Models/PredictionRecord';
import { isDBConnected } from '../config/db';
import { canUserAccessField } from '../services/iot-domain.service';
import {
  getModelAndDataReadiness,
  getPredictiveIntelligenceOverview,
  persistRiskEvaluationSnapshot,
} from '../services/predictive-intelligence.service';
import { safeErr } from '../utils/errors';

const ensureDB = (res: Response): boolean => {
  if (!isDBConnected && mongoose.connection.readyState !== 1) {
    res.status(503).json({
      success: false,
      message: 'Persistent database unavailable. Predictive intelligence requires MongoDB.',
    });
    return false;
  }
  return true;
};

export const getIntelligenceOverview = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const fieldId = typeof req.query.fieldId === 'string' ? req.query.fieldId : undefined;
    if (fieldId) {
      const allowed = await canUserAccessField(
        {
          id: String(user.id),
          email: user.email,
          role: user.role,
          isDemo: Boolean(user.isDemo),
        },
        fieldId
      );
      if (!allowed) {
        return res.status(403).json({ success: false, message: 'Forbidden: field access denied.' });
      }
    }
    const data = await getPredictiveIntelligenceOverview(String(user.id), fieldId);
    return res.status(200).json({ success: true, data });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'intelligence') });
  }
};

export const getModelsReadiness = (_req: Request, res: Response) => {
  return res.status(200).json({ success: true, data: getModelAndDataReadiness() });
};

export const getPredictionHistory = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const ownerOid = new mongoose.Types.ObjectId(String(user.id));
    const records = await PredictionRecord.find({ ownerId: ownerOid })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return res.status(200).json({ success: true, count: records.length, data: records });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'intelligence') });
  }
};

export const evaluateAndPersistRisks = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const fieldId = typeof req.body?.fieldId === 'string' ? req.body.fieldId : undefined;
    if (fieldId) {
      const allowed = await canUserAccessField(
        {
          id: String(user.id),
          email: user.email,
          role: user.role,
          isDemo: Boolean(user.isDemo),
        },
        fieldId
      );
      if (!allowed) {
        return res.status(403).json({ success: false, message: 'Forbidden: field access denied.' });
      }
    }
    const result = await persistRiskEvaluationSnapshot(String(user.id), fieldId);
    return res.status(201).json({ success: true, ...result });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'intelligence') });
  }
};
