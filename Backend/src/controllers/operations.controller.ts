import { Request, Response } from 'express';
import mongoose from 'mongoose';
import CultivationCycle from '../../../Database/Models/CultivationCycle';
import FarmActivity from '../../../Database/Models/FarmActivity';
import Field from '../../../Database/Models/Field';
import { isDBConnected } from '../config/db';
import { isOwnerOrAdmin, isRealAdmin } from '../middleware/auth';
import { canUserAccessField } from '../services/iot-domain.service';
import { safeErr } from '../utils/errors';

const ALLOWED_CATEGORIES = new Set([
  'land_preparation',
  'nursery_planting',
  'irrigation',
  'fertilizer_nutrient',
  'weed_pest',
  'crop_maintenance',
  'harvesting',
]);

const ensureDB = (res: Response): boolean => {
  if (!isDBConnected && mongoose.connection.readyState !== 1) {
    res.status(503).json({
      success: false,
      message: 'Persistent database unavailable. Farm operations require MongoDB.',
    });
    return false;
  }
  return true;
};

const parseOptionalDate = (val: unknown): Date | null | 'INVALID' => {
  if (val === undefined || val === null || val === '') return null;
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? 'INVALID' : d;
};

export const validateCycleDates = (dates: {
  sowingDate?: Date | null;
  transplantationDate?: Date | null;
  expectedHarvestDate?: Date | null;
  actualHarvestDate?: Date | null;
}): string | null => {
  if (
    dates.sowingDate &&
    dates.transplantationDate &&
    dates.transplantationDate < dates.sowingDate
  ) {
    return 'Transplantation date cannot be earlier than sowing date.';
  }
  if (
    dates.sowingDate &&
    dates.expectedHarvestDate &&
    dates.expectedHarvestDate < dates.sowingDate
  ) {
    return 'Expected harvest date cannot be earlier than sowing date.';
  }
  if (dates.sowingDate && dates.actualHarvestDate && dates.actualHarvestDate < dates.sowingDate) {
    return 'Actual harvest date cannot be earlier than sowing date.';
  }
  return null;
};

// ── Cultivation Cycles ───────────────────────────────────────────────────────

export const listCycles = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const ownerOid = new mongoose.Types.ObjectId(String(user.id));
    const filter: Record<string, any> = isRealAdmin(user) ? {} : { ownerId: ownerOid };
    if (req.query?.fieldId && mongoose.isValidObjectId(String(req.query.fieldId))) {
      filter.fieldId = new mongoose.Types.ObjectId(String(req.query.fieldId));
    }
    if (req.query?.status) filter.status = String(req.query.status);
    const rows = await CultivationCycle.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    return res.status(200).json({ success: true, count: rows.length, data: rows });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'operations') });
  }
};

export const createCycle = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const {
      fieldId,
      crop,
      variety,
      season,
      plantingMethod,
      nurseryDate,
      sowingDate,
      transplantationDate,
      expectedHarvestDate,
      actualHarvestDate,
      currentGrowthStage,
      status,
      notes,
    } = req.body || {};

    if (!fieldId || !mongoose.isValidObjectId(String(fieldId)) || !crop) {
      return res
        .status(400)
        .json({ success: false, message: 'Valid fieldId and crop are required.' });
    }
    const allowed = await canUserAccessField(
      {
        id: String(user.id),
        email: user.email,
        role: user.role,
        isDemo: Boolean(user.isDemo),
      },
      String(fieldId)
    );
    if (!allowed) {
      return res.status(403).json({ success: false, message: 'Forbidden: field access denied.' });
    }
    const field: any = await Field.findById(String(fieldId)).lean();
    if (!field) return res.status(404).json({ success: false, message: 'Field not found.' });

    const dNursery = parseOptionalDate(nurseryDate);
    const dSowing = parseOptionalDate(sowingDate);
    const dTransplant = parseOptionalDate(transplantationDate);
    const dExpHarvest = parseOptionalDate(expectedHarvestDate);
    const dActHarvest = parseOptionalDate(actualHarvestDate);
    if ([dNursery, dSowing, dTransplant, dExpHarvest, dActHarvest].includes('INVALID')) {
      return res.status(400).json({ success: false, message: 'Invalid date value supplied.' });
    }

    const dateErr = validateCycleDates({
      sowingDate: dSowing as Date | null,
      transplantationDate: dTransplant as Date | null,
      expectedHarvestDate: dExpHarvest as Date | null,
      actualHarvestDate: dActHarvest as Date | null,
    });
    if (dateErr) return res.status(400).json({ success: false, message: dateErr });

    const cycle = await CultivationCycle.create({
      ownerId: field.ownerId,
      farmId: field.farmId,
      fieldId: field._id,
      crop: String(crop).trim(),
      variety: variety ? String(variety).trim() : undefined,
      season: season ? String(season).trim() : undefined,
      plantingMethod: plantingMethod ? String(plantingMethod).trim() : undefined,
      nurseryDate: dNursery as Date | null,
      sowingDate: dSowing as Date | null,
      transplantationDate: dTransplant as Date | null,
      expectedHarvestDate: dExpHarvest as Date | null,
      actualHarvestDate: dActHarvest as Date | null,
      currentGrowthStage: currentGrowthStage ? String(currentGrowthStage).trim() : null,
      status: status || 'planned',
      notes: notes ? String(notes).trim() : undefined,
      provenance: 'farmer_entered',
    });

    return res.status(201).json({ success: true, data: cycle });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'operations'),
    });
  }
};

export const updateCycle = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const cycleId = String(req.params.cycleId);
    if (!mongoose.isValidObjectId(cycleId)) {
      return res.status(400).json({ success: false, message: 'Invalid cycleId.' });
    }
    const cycle = await CultivationCycle.findById(cycleId);
    if (!cycle)
      return res.status(404).json({ success: false, message: 'Cultivation cycle not found.' });
    if (!isOwnerOrAdmin(cycle.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: cycle access denied.' });
    }

    const body = req.body || {};
    if (body.crop !== undefined) cycle.crop = String(body.crop).trim();
    if (body.variety !== undefined) cycle.variety = String(body.variety).trim();
    if (body.season !== undefined) cycle.season = String(body.season).trim();
    if (body.plantingMethod !== undefined)
      cycle.plantingMethod = String(body.plantingMethod).trim();
    if (body.status !== undefined) cycle.status = body.status;
    if (body.notes !== undefined) cycle.notes = String(body.notes).trim();

    for (const key of [
      'nurseryDate',
      'sowingDate',
      'transplantationDate',
      'expectedHarvestDate',
      'actualHarvestDate',
    ] as const) {
      if (body[key] !== undefined) {
        const parsed = parseOptionalDate(body[key]);
        if (parsed === 'INVALID') {
          return res.status(400).json({ success: false, message: `Invalid ${key}.` });
        }
        cycle[key] = parsed;
      }
    }

    const dateErr = validateCycleDates({
      sowingDate: cycle.sowingDate,
      transplantationDate: cycle.transplantationDate,
      expectedHarvestDate: cycle.expectedHarvestDate,
      actualHarvestDate: cycle.actualHarvestDate,
    });
    if (dateErr) return res.status(400).json({ success: false, message: dateErr });

    await cycle.save();
    return res.status(200).json({ success: true, data: cycle });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'operations'),
    });
  }
};

export const recordGrowthStage = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const cycleId = String(req.params.cycleId);
    if (!mongoose.isValidObjectId(cycleId)) {
      return res.status(400).json({ success: false, message: 'Invalid cycleId.' });
    }
    const cycle = await CultivationCycle.findById(cycleId);
    if (!cycle)
      return res.status(404).json({ success: false, message: 'Cultivation cycle not found.' });
    if (!isOwnerOrAdmin(cycle.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: cycle access denied.' });
    }

    const { stage, observedDate, notes } = req.body || {};
    if (!stage || !String(stage).trim()) {
      return res
        .status(400)
        .json({ success: false, message: 'Observed growth stage is required.' });
    }
    const parsed = parseOptionalDate(observedDate || new Date().toISOString());
    if (parsed === 'INVALID' || !parsed) {
      return res.status(400).json({ success: false, message: 'Valid observedDate is required.' });
    }

    cycle.growthStageHistory.push({
      stage: String(stage).trim(),
      observedDate: parsed,
      notes: notes ? String(notes).trim() : undefined,
    });
    cycle.growthStageHistory.sort(
      (a: any, b: any) => new Date(a.observedDate).getTime() - new Date(b.observedDate).getTime()
    );
    cycle.currentGrowthStage = cycle.growthStageHistory[cycle.growthStageHistory.length - 1].stage;

    await cycle.save();
    return res.status(200).json({ success: true, data: cycle });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'operations'),
    });
  }
};

// ── Farm Activities ──────────────────────────────────────────────────────────

export const listActivities = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const ownerOid = new mongoose.Types.ObjectId(String(user.id));
    const filter: Record<string, any> = isRealAdmin(user) ? {} : { ownerId: ownerOid };
    if (req.query?.fieldId && mongoose.isValidObjectId(String(req.query.fieldId))) {
      filter.fieldId = new mongoose.Types.ObjectId(String(req.query.fieldId));
    }
    if (req.query?.cycleId && mongoose.isValidObjectId(String(req.query.cycleId))) {
      filter.cultivationCycleId = new mongoose.Types.ObjectId(String(req.query.cycleId));
    }
    if (req.query?.category && ALLOWED_CATEGORIES.has(String(req.query.category))) {
      filter.category = String(req.query.category);
    }
    if (req.query?.status) filter.status = String(req.query.status);
    if (req.query?.startDate || req.query?.endDate) {
      filter.activityDate = {};
      if (req.query.startDate) filter.activityDate.$gte = new Date(String(req.query.startDate));
      if (req.query.endDate) filter.activityDate.$lte = new Date(String(req.query.endDate));
    }

    const rows = await FarmActivity.find(filter).sort({ activityDate: -1 }).limit(200).lean();
    return res.status(200).json({ success: true, count: rows.length, data: rows });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'operations') });
  }
};

export const createActivity = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const {
      fieldId,
      cultivationCycleId,
      category,
      activityType,
      activityDate,
      status,
      description,
      quantity,
      unit,
      productName,
      growthStage,
      notes,
    } = req.body || {};

    if (!fieldId || !mongoose.isValidObjectId(String(fieldId))) {
      return res.status(400).json({ success: false, message: 'Valid fieldId is required.' });
    }
    if (!category || !ALLOWED_CATEGORIES.has(String(category))) {
      return res
        .status(400)
        .json({ success: false, message: 'Valid activity category is required.' });
    }
    if (!activityType || !String(activityType).trim()) {
      return res.status(400).json({ success: false, message: 'activityType is required.' });
    }

    const parsedDate = parseOptionalDate(activityDate);
    if (parsedDate === 'INVALID' || !parsedDate) {
      return res.status(400).json({ success: false, message: 'Valid activityDate is required.' });
    }

    const resolvedStatus = status === 'planned' || status === 'cancelled' ? status : 'completed';
    // Prevent impossible future actual-activity dates
    if (resolvedStatus === 'completed' && parsedDate.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
      return res.status(400).json({
        success: false,
        message: 'Completed activities cannot be dated in the future. Mark as "planned" instead.',
      });
    }

    if (quantity !== undefined && quantity !== null && quantity !== '') {
      const q = Number(quantity);
      if (!Number.isFinite(q) || q < 0) {
        return res
          .status(400)
          .json({ success: false, message: 'Quantity must be a non-negative number.' });
      }
    }

    const allowed = await canUserAccessField(
      {
        id: String(user.id),
        email: user.email,
        role: user.role,
        isDemo: Boolean(user.isDemo),
      },
      String(fieldId)
    );
    if (!allowed) {
      return res.status(403).json({ success: false, message: 'Forbidden: field access denied.' });
    }
    const field: any = await Field.findById(String(fieldId)).lean();
    if (!field) return res.status(404).json({ success: false, message: 'Field not found.' });

    let validCycleId: mongoose.Types.ObjectId | null = null;
    if (cultivationCycleId && mongoose.isValidObjectId(String(cultivationCycleId))) {
      const cycle: any = await CultivationCycle.findById(String(cultivationCycleId)).lean();
      if (
        !cycle ||
        String(cycle.fieldId) !== String(field._id) ||
        !isOwnerOrAdmin(cycle.ownerId, user)
      ) {
        return res.status(400).json({
          success: false,
          message: 'Selected cultivation cycle does not belong to this field.',
        });
      }
      validCycleId = cycle._id;
    }

    const activity = await FarmActivity.create({
      ownerId: field.ownerId,
      farmId: field.farmId,
      fieldId: field._id,
      cultivationCycleId: validCycleId,
      category: String(category),
      activityType: String(activityType).trim(),
      activityDate: parsedDate,
      status: resolvedStatus,
      description: description ? String(description).trim() : undefined,
      quantity:
        quantity !== undefined && quantity !== null && quantity !== '' ? Number(quantity) : null,
      unit: unit ? String(unit).trim() : null,
      productName: productName ? String(productName).trim() : null,
      growthStage: growthStage ? String(growthStage).trim() : null,
      notes: notes ? String(notes).trim() : undefined,
      provenance: 'farmer_entered',
    });

    return res.status(201).json({ success: true, data: activity });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'operations'),
    });
  }
};

export const updateActivity = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const activityId = String(req.params.activityId);
    if (!mongoose.isValidObjectId(activityId)) {
      return res.status(400).json({ success: false, message: 'Invalid activityId.' });
    }
    const act = await FarmActivity.findById(activityId);
    if (!act) return res.status(404).json({ success: false, message: 'Activity not found.' });
    if (!isOwnerOrAdmin(act.ownerId, user)) {
      return res
        .status(403)
        .json({ success: false, message: 'Forbidden: activity access denied.' });
    }
    const body = req.body || {};
    if (body.category !== undefined && ALLOWED_CATEGORIES.has(String(body.category))) {
      act.category = body.category;
    }
    if (body.activityType !== undefined) act.activityType = String(body.activityType).trim();
    if (body.status !== undefined) act.status = body.status;
    if (body.description !== undefined) act.description = String(body.description).trim();
    if (body.productName !== undefined) act.productName = String(body.productName).trim();
    if (body.unit !== undefined) act.unit = String(body.unit).trim();
    if (body.notes !== undefined) act.notes = String(body.notes).trim();
    if (body.quantity !== undefined) {
      if (body.quantity === null || body.quantity === '') {
        act.quantity = null;
      } else {
        const q = Number(body.quantity);
        if (!Number.isFinite(q) || q < 0) {
          return res
            .status(400)
            .json({ success: false, message: 'Quantity must be non-negative.' });
        }
        act.quantity = q;
      }
    }
    if (body.activityDate !== undefined) {
      const parsed = parseOptionalDate(body.activityDate);
      if (parsed === 'INVALID' || !parsed) {
        return res.status(400).json({ success: false, message: 'Invalid activityDate.' });
      }
      act.activityDate = parsed;
    }
    await act.save();
    return res.status(200).json({ success: true, data: act });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'operations'),
    });
  }
};

export const deleteActivity = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const activityId = String(req.params.activityId);
    if (!mongoose.isValidObjectId(activityId)) {
      return res.status(400).json({ success: false, message: 'Invalid activityId.' });
    }
    const act = await FarmActivity.findById(activityId);
    if (!act) return res.status(404).json({ success: false, message: 'Activity not found.' });
    if (!isOwnerOrAdmin(act.ownerId, user)) {
      return res
        .status(403)
        .json({ success: false, message: 'Forbidden: activity access denied.' });
    }
    await act.deleteOne();
    return res.status(200).json({ success: true, message: 'Activity deleted.' });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'operations') });
  }
};

export const getOperationsOverview = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const ownerOid = new mongoose.Types.ObjectId(String(user.id));
    const fieldFilter =
      req.query?.fieldId && mongoose.isValidObjectId(String(req.query.fieldId))
        ? { fieldId: new mongoose.Types.ObjectId(String(req.query.fieldId)) }
        : {};

    const [cycles, activities] = await Promise.all([
      CultivationCycle.find({ ownerId: ownerOid, ...fieldFilter })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      FarmActivity.find({ ownerId: ownerOid, ...fieldFilter })
        .sort({ activityDate: -1 })
        .limit(200)
        .lean(),
    ]);

    const activeCycles = cycles.filter((c: any) =>
      ['planned', 'active', 'growing', 'ready_for_harvest'].includes(c.status)
    );
    const harvestedCycles = cycles.filter((c: any) =>
      ['harvested', 'completed'].includes(c.status)
    );
    const upcomingActivities = activities
      .filter((a: any) => a.status === 'planned')
      .sort(
        (a: any, b: any) => new Date(a.activityDate).getTime() - new Date(b.activityDate).getTime()
      );
    const completedActivities = activities.filter((a: any) => a.status === 'completed');

    return res.status(200).json({
      success: true,
      data: {
        summary: {
          activeCyclesCount: activeCycles.length,
          harvestedCyclesCount: harvestedCycles.length,
          upcomingActivitiesCount: upcomingActivities.length,
          completedActivitiesCount: completedActivities.length,
          fieldsUnderCultivation: new Set(activeCycles.map((c: any) => String(c.fieldId))).size,
        },
        cycles,
        activities,
        upcomingActivities: upcomingActivities.slice(0, 10),
        recentCompleted: completedActivities.slice(0, 10),
      },
    });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'operations') });
  }
};
