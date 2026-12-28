import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { FieldIntelligenceService } from '../services/field-intelligence.service';
import Device from '../../../Database/Models/Device';
import User from '../../../Database/Models/User';
import { isDBConnected } from '../config/db';
import {
  canUserAccessField,
  getAssignedFarmerIdsForAgronomist,
} from '../services/iot-domain.service';
import { isRealAdmin } from '../middleware/auth';
import { safeErr } from '../utils/errors';

/** A client-supplied field or device id must belong to the caller before its data is read. */
const canReadRequestedScope = async (
  user: any,
  fieldId?: unknown,
  deviceId?: unknown
): Promise<boolean> => {
  if (!isDBConnected && mongoose.connection.readyState !== 1) return true;
  if (isRealAdmin(user)) return true;
  if (fieldId && !(await canUserAccessField(user, String(fieldId)))) return false;
  if (deviceId !== undefined && deviceId !== null && deviceId !== '') {
    if (typeof deviceId !== 'string') return false;
    const device: any = await Device.findOne({ deviceId: { $eq: deviceId } })
      .select('ownerId')
      .lean();
    if (!device || String(device.ownerId) !== String(user?.id)) return false;
  }
  return true;
};

/**
 * GET /api/field-intelligence/context
 * Phase 2: Retrieves unified field context and data-quality status
 */
export const getFieldContext = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id || 'demo-farmer';
    const fieldId = (req.query.fieldId as string) || undefined;
    const cropType = (req.query.cropType as string) || undefined;
    const cropStage = (req.query.cropStage as string) || undefined;
    const moistureOverride =
      req.query.moistureOverride !== undefined ? Number(req.query.moistureOverride) : undefined;

    if (!(await canReadRequestedScope((req as any).user, fieldId))) {
      return res.status(403).json({ success: false, message: 'Forbidden: not your field.' });
    }

    const context = await FieldIntelligenceService.getFieldContext(userId, {
      fieldId,
      cropType,
      cropStage,
      soilMoistureOverride: moistureOverride,
    });

    return res.status(200).json({
      success: true,
      data: context,
    });
  } catch (error: any) {
    console.error('❌ [FIELD INTELLIGENCE CONTEXT ERROR]', error.message);
    return res.status(500).json({
      success: false,
      message: safeErr(error, 'Error fetching unified field context', 'field-intelligence'),
    });
  }
};

/**
 * POST /api/field-intelligence/recommend
 * Phase 3: Generates an evidence-based recommendation for a field
 */
export const getRecommendation = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id || 'demo-farmer';
    const context = req.body || {};

    if (!(await canReadRequestedScope((req as any).user, context.fieldId, context.deviceId))) {
      return res.status(403).json({ success: false, message: 'Forbidden: not your field.' });
    }

    const recommendation = await FieldIntelligenceService.generateRecommendation(userId, context);

    return res.status(200).json({
      success: true,
      data: recommendation,
    });
  } catch (error: any) {
    console.error('❌ [FIELD INTELLIGENCE ERROR]', error.message);
    const status = error.statusCode || 500;
    return res.status(status).json({
      success: false,
      message:
        status >= 500
          ? safeErr(error, 'Error generating field recommendation', 'field-intelligence')
          : error.message || 'Error generating field recommendation',
    });
  }
};

/**
 * POST /api/field-intelligence/action
 * Phase 4: Records the farmer's response to an actionable recommendation
 */
export const recordAction = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user || {};
    const userId = user.id || 'demo-farmer';
    const actorName = user.name || (user.role === 'farmer' ? 'Farmer' : 'Farm Operator');
    const { recommendationId, actionTaken, notes } = req.body;

    if (!recommendationId || !actionTaken) {
      return res.status(400).json({
        success: false,
        message: 'recommendationId and actionTaken are required.',
      });
    }

    const validActions = [
      'irrigated',
      'postponed',
      'inspected',
      'dismissed',
      'accepted',
      'rejected',
      'requested_review',
    ];
    if (!validActions.includes(actionTaken)) {
      return res.status(400).json({
        success: false,
        message: `Invalid actionTaken. Must be one of: ${validActions.join(', ')}.`,
      });
    }

    const updated = await FieldIntelligenceService.recordFarmerAction(
      userId,
      recommendationId,
      actionTaken,
      notes,
      user.id,
      actorName
    );

    return res.status(200).json({
      success: true,
      message: `Farmer action '${actionTaken}' recorded successfully.`,
      data: updated,
    });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return res.status(status).json({
      success: false,
      message:
        status >= 500
          ? safeErr(error, 'Error recording farmer action', 'field-intelligence')
          : error.message || 'Error recording farmer action',
    });
  }
};

/**
 * POST /api/field-intelligence/evaluate
 * Phase 5: Evaluates the follow-up sensor reading against the expected agronomic condition
 */
export const evaluateFollowUp = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id || 'demo-farmer';
    const { recommendationId, subsequentTelemetry } = req.body;

    if (!recommendationId || !subsequentTelemetry || subsequentTelemetry.moisture === undefined) {
      return res.status(400).json({
        success: false,
        message: 'recommendationId and subsequentTelemetry.moisture are required.',
      });
    }

    const evaluation = await FieldIntelligenceService.evaluateFollowUp(
      userId,
      recommendationId,
      subsequentTelemetry
    );

    return res.status(200).json({
      success: true,
      message: 'Closed-loop follow-up evaluation completed.',
      data: evaluation,
    });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return res.status(status).json({
      success: false,
      message:
        status >= 500
          ? safeErr(error, 'Error evaluating follow-up outcome', 'field-intelligence')
          : error.message || 'Error evaluating follow-up outcome',
    });
  }
};

/**
 * GET /api/field-intelligence/timeline/:fieldId?
 * Phase 4: Retrieves chronological audit timeline of recommendations, actions, and outcomes
 */
export const getFieldTimeline = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const userId = user?.id || 'demo-farmer';
    const isAdmin = isRealAdmin(user);
    const isAgronomist = user?.role === 'agronomist';
    const fieldIdParam = req.params.fieldId;
    const fieldIdQuery = req.query.fieldId;
    const fieldId =
      typeof fieldIdParam === 'string'
        ? fieldIdParam
        : typeof fieldIdQuery === 'string'
          ? fieldIdQuery
          : undefined;
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));

    if (fieldId && !(await canReadRequestedScope(user, fieldId))) {
      return res.status(403).json({ success: false, message: 'Forbidden: not your field.' });
    }

    const allowedFarmerIds = isAgronomist
      ? await getAssignedFarmerIdsForAgronomist(user)
      : undefined;

    const timeline = await FieldIntelligenceService.getFieldTimeline(
      userId,
      fieldId,
      limit,
      isAdmin,
      allowedFarmerIds
    );

    return res.status(200).json({
      success: true,
      data: timeline,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: safeErr(error, 'Error fetching field timeline', 'field-intelligence'),
    });
  }
};

/**
 * POST /api/field-intelligence/review
 * Phase 7: Agronomist review workflow
 */
export const recordAgronomistReview = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user || {};
    const reviewerId = user.id || 'agronomist-01';
    let reviewerName =
      typeof user.name === 'string' && user.name.trim()
        ? user.name.trim()
        : 'Specialist Agronomist';

    if (
      user.id &&
      (isDBConnected || mongoose.connection.readyState === 1 || User.db?.readyState === 1)
    ) {
      const reviewerFilter = mongoose.isValidObjectId(String(user.id))
        ? { $or: [{ _id: user.id }, { id: { $eq: String(user.id) } }] }
        : { id: { $eq: String(user.id) } };
      const reviewerDoc: any = await User.findOne(reviewerFilter).select('name').lean();
      if (typeof reviewerDoc?.name === 'string' && reviewerDoc.name.trim()) {
        reviewerName = reviewerDoc.name.trim();
      }
    }
    const { recommendationId, status, notes } = req.body;

    if (!recommendationId || !status) {
      return res.status(400).json({
        success: false,
        message: 'recommendationId and status are required.',
      });
    }

    const validStatuses = ['endorsed', 'revision_requested', 'inspection_required'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid review status. Must be one of: ${validStatuses.join(', ')}.`,
      });
    }

    const allowedFarmerIds =
      user.role === 'agronomist' ? await getAssignedFarmerIdsForAgronomist(user) : undefined;

    const updated = await FieldIntelligenceService.recordAgronomistReview(
      user.id,
      reviewerId,
      reviewerName,
      recommendationId,
      status,
      notes,
      allowedFarmerIds
    );

    return res.status(200).json({
      success: true,
      message: `Agronomist review '${status}' recorded successfully.`,
      data: updated,
    });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return res.status(status).json({
      success: false,
      message:
        status >= 500
          ? safeErr(error, 'Error recording agronomist review', 'field-intelligence')
          : error.message || 'Error recording agronomist review',
    });
  }
};

/**
 * GET /api/field-intelligence/reviews
 * Phase 7: Retrieves pending reviews for agronomists
 */
export const getPendingReviews = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user || {};
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 20));
    const allowedFarmerIds =
      user.role === 'agronomist' ? await getAssignedFarmerIdsForAgronomist(user) : undefined;
    const reviews = await FieldIntelligenceService.getPendingReviews(limit, allowedFarmerIds);

    return res.status(200).json({
      success: true,
      data: reviews,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: safeErr(error, 'Error fetching pending reviews', 'field-intelligence'),
    });
  }
};

/**
 * GET /api/field-intelligence/history
 * Returns historical recommendations and closed-loop actions
 */
export const getHistory = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id || 'demo-farmer';
    const farmId = (req.query.farmId as string) || 'farm-01';
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 10));

    const history = await FieldIntelligenceService.getHistory(userId, farmId, limit);

    return res.status(200).json({
      success: true,
      data: history,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: safeErr(error, 'Error fetching recommendation history', 'field-intelligence'),
    });
  }
};
