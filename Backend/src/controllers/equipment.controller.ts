import { Request, Response } from 'express';
import mongoose from 'mongoose';
import EquipmentListing from '../../../Database/Models/EquipmentListing';
import EquipmentRentalRequest from '../../../Database/Models/EquipmentRentalRequest';
import Farm from '../../../Database/Models/Farm';
import FarmExpense from '../../../Database/Models/FarmExpense';
import { isDBConnected } from '../config/db';
import { escapeRegExp, isOwnerOrAdmin, isRealAdmin } from '../middleware/auth';
import { safeErr } from '../utils/errors';

const EQUIPMENT_CATEGORIES = [
  'tractor',
  'rotavator',
  'harvester',
  'seed_drill',
  'sprayer',
  'water_pump',
  'tillage_equipment',
  'irrigation_equipment',
  'other',
];

const ensureDB = (res: Response): boolean => {
  if (!isDBConnected && mongoose.connection.readyState !== 1) {
    res.status(503).json({ success: false, message: 'Persistent database unavailable.' });
    return false;
  }
  return true;
};

const sanitizePublicEquipment = (doc: any) => ({
  _id: doc._id,
  ownerId: doc.ownerId,
  ownerDisplayName: doc.ownerDisplayName,
  name: doc.name,
  description: doc.description,
  category: doc.category,
  make: doc.make || null,
  modelName: doc.modelName || null,
  specifications: doc.specifications || null,
  rentalRateInr: doc.rentalRateInr,
  pricingUnit: doc.pricingUnit,
  location: doc.location,
  state: doc.state || null,
  district: doc.district || null,
  availabilityStatus: doc.availabilityStatus,
  unavailableReason: doc.unavailableReason || null,
  status: doc.status,
  imageUrl: doc.imageUrl || null,
  verificationStatus: doc.verificationStatus || 'unverified',
  provenance: doc.provenance || 'user_submitted',
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

export const calculateRentalEstimate = (
  rate: number,
  pricingUnit: 'hour' | 'day' | 'week',
  startDate: Date,
  endDate: Date
): { durationDays: number; estimatedTotalInr: number } => {
  const diffMs = endDate.getTime() - startDate.getTime();
  const durationDays = Math.max(1, Math.floor(diffMs / 86400000) + 1);
  let total = rate * durationDays;
  if (pricingUnit === 'week') {
    total = rate * Math.ceil(durationDays / 7);
  } else if (pricingUnit === 'hour') {
    // Transparent 8-hour/day estimate basis for multi-day requests
    total = rate * 8 * durationDays;
  }
  return { durationDays, estimatedTotalInr: Math.round(total * 100) / 100 };
};

export const datesOverlap = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean =>
  aStart.getTime() <= bEnd.getTime() && aEnd.getTime() >= bStart.getTime();

export const listEquipmentListings = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const location = typeof req.query.location === 'string' ? req.query.location.trim() : '';
    const availableOnly = req.query.availableOnly === 'true';
    const sortBy = typeof req.query.sort === 'string' ? req.query.sort : 'latest';
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '12'), 10) || 12));

    const filter: any = { status: 'active', verificationStatus: { $ne: 'rejected' } };
    if (category && category !== 'all' && EQUIPMENT_CATEGORIES.includes(category)) {
      filter.category = category;
    }
    if (location) {
      filter.location = { $regex: escapeRegExp(location), $options: 'i' };
    }
    if (q) {
      const escaped = escapeRegExp(q);
      filter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { description: { $regex: escaped, $options: 'i' } },
        { make: { $regex: escaped, $options: 'i' } },
        { modelName: { $regex: escaped, $options: 'i' } },
      ];
    }
    if (availableOnly) {
      filter.availabilityStatus = 'available';
    }

    const sortSpec: any =
      sortBy === 'price_asc'
        ? { rentalRateInr: 1, createdAt: -1 }
        : sortBy === 'price_desc'
          ? { rentalRateInr: -1, createdAt: -1 }
          : { createdAt: -1 };

    const [items, total] = await Promise.all([
      EquipmentListing.find(filter)
        .sort(sortSpec)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      EquipmentListing.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: items.map(sanitizePublicEquipment),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'equipment') });
  }
};

export const getEquipmentById = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid equipment ID.' });
    }
    const doc: any = await EquipmentListing.findById(id).lean();
    if (!doc || doc.status === 'archived') {
      return res.status(404).json({ success: false, message: 'Equipment not found.' });
    }
    return res.status(200).json({ success: true, data: sanitizePublicEquipment(doc) });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'equipment') });
  }
};

export const getMyEquipmentListings = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const items = await EquipmentListing.find({
      ownerId: new mongoose.Types.ObjectId(String(user.id)),
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.status(200).json({ success: true, data: items.map(sanitizePublicEquipment) });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'equipment') });
  }
};

export const createEquipmentListing = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const {
      name,
      description,
      category,
      make,
      modelName,
      specifications,
      rentalRateInr,
      pricingUnit,
      location,
      state,
      district,
    } = req.body || {};

    if (!name || !description || !category || !location) {
      return res.status(400).json({
        success: false,
        message: 'Name, description, category, and location are required.',
      });
    }
    if (!EQUIPMENT_CATEGORIES.includes(String(category))) {
      return res.status(400).json({ success: false, message: 'Invalid equipment category.' });
    }
    const unit = ['hour', 'day', 'week'].includes(String(pricingUnit))
      ? String(pricingUnit)
      : 'day';
    const rate = Number(rentalRateInr);
    if (!Number.isFinite(rate) || rate < 0) {
      return res.status(400).json({
        success: false,
        message: 'Rental rate must be a non-negative number.',
      });
    }

    const doc = await EquipmentListing.create({
      ownerId: new mongoose.Types.ObjectId(String(user.id)),
      ownerDisplayName: String(user.name || 'Equipment Owner').trim(),
      name: String(name).trim(),
      description: String(description).trim(),
      category: String(category),
      make: make ? String(make).trim() : undefined,
      modelName: modelName ? String(modelName).trim() : undefined,
      specifications: specifications ? String(specifications).trim() : undefined,
      rentalRateInr: Math.round(rate * 100) / 100,
      pricingUnit: unit,
      location: String(location).trim(),
      state: state ? String(state).trim() : undefined,
      district: district ? String(district).trim() : undefined,
      availabilityStatus: 'available',
      status: 'active',
      verificationStatus: 'unverified',
      provenance: 'user_submitted',
    });

    return res.status(201).json({ success: true, data: sanitizePublicEquipment(doc) });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'equipment'),
    });
  }
};

export const updateEquipmentListing = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid equipment ID.' });
    }
    const doc: any = await EquipmentListing.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: 'Equipment not found.' });
    if (!isOwnerOrAdmin(doc.ownerId, user)) {
      return res
        .status(403)
        .json({ success: false, message: 'Forbidden: equipment access denied.' });
    }

    const body = req.body || {};
    if (body.name !== undefined) doc.name = String(body.name).trim();
    if (body.description !== undefined) doc.description = String(body.description).trim();
    if (body.make !== undefined) doc.make = String(body.make).trim();
    if (body.modelName !== undefined) doc.modelName = String(body.modelName).trim();
    if (body.specifications !== undefined) doc.specifications = String(body.specifications).trim();
    if (body.location !== undefined) doc.location = String(body.location).trim();
    if (body.rentalRateInr !== undefined) {
      const r = Number(body.rentalRateInr);
      if (!Number.isFinite(r) || r < 0) {
        return res
          .status(400)
          .json({ success: false, message: 'Rental rate must be non-negative.' });
      }
      doc.rentalRateInr = Math.round(r * 100) / 100;
    }
    if (
      body.pricingUnit !== undefined &&
      ['hour', 'day', 'week'].includes(String(body.pricingUnit))
    ) {
      doc.pricingUnit = String(body.pricingUnit);
    }
    if (
      body.availabilityStatus !== undefined &&
      ['available', 'unavailable'].includes(String(body.availabilityStatus))
    ) {
      doc.availabilityStatus = String(body.availabilityStatus);
      if (doc.availabilityStatus === 'available') doc.unavailableReason = undefined;
    }
    if (
      body.status !== undefined &&
      ['active', 'paused', 'archived'].includes(String(body.status))
    ) {
      doc.status = String(body.status);
    }

    await doc.save();
    return res.status(200).json({ success: true, data: sanitizePublicEquipment(doc) });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'equipment'),
    });
  }
};

export const markEquipmentUnavailable = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid equipment ID.' });
    }
    const doc: any = await EquipmentListing.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: 'Equipment not found.' });
    if (!isOwnerOrAdmin(doc.ownerId, user)) {
      return res
        .status(403)
        .json({ success: false, message: 'Forbidden: equipment access denied.' });
    }
    doc.availabilityStatus = 'unavailable';
    doc.unavailableReason = req.body?.reason
      ? String(req.body.reason).trim()
      : 'Marked unavailable by owner';
    await doc.save();
    return res.status(200).json({ success: true, data: sanitizePublicEquipment(doc) });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'equipment'),
    });
  }
};

export const createRentalRequest = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const { equipmentId, startDate, endDate, purpose } = req.body || {};
    if (!equipmentId || !mongoose.isValidObjectId(String(equipmentId)) || !startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: 'Valid equipmentId, startDate, and endDate are required.',
      });
    }
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      return res.status(400).json({
        success: false,
        message: 'Invalid date range: endDate must be on or after startDate.',
      });
    }

    const eq: any = await EquipmentListing.findById(String(equipmentId)).lean();
    if (!eq || eq.status !== 'active') {
      return res
        .status(404)
        .json({ success: false, message: 'Active equipment listing not found.' });
    }
    if (eq.availabilityStatus !== 'available') {
      return res.status(409).json({
        success: false,
        message: 'Equipment is currently marked unavailable by the owner.',
      });
    }
    if (String(eq.ownerId) === String(user.id)) {
      return res.status(400).json({
        success: false,
        message: 'You cannot request to rent your own equipment.',
      });
    }

    const conflict = await EquipmentRentalRequest.findOne({
      equipmentId: eq._id,
      status: 'approved',
      startDate: { $lte: end },
      endDate: { $gte: start },
    }).lean();
    if (conflict) {
      return res.status(409).json({
        success: false,
        message: 'Requested dates overlap with an existing approved booking.',
      });
    }

    const { durationDays, estimatedTotalInr } = calculateRentalEstimate(
      Number(eq.rentalRateInr),
      eq.pricingUnit,
      start,
      end
    );

    const doc = await EquipmentRentalRequest.create({
      equipmentId: eq._id,
      ownerId: eq.ownerId,
      renterId: new mongoose.Types.ObjectId(String(user.id)),
      renterDisplayName: String(user.name || 'Registered Farmer').trim(),
      equipmentNameSnapshot: eq.name,
      rentalRateInrSnapshot: eq.rentalRateInr,
      pricingUnitSnapshot: eq.pricingUnit,
      startDate: start,
      endDate: end,
      durationDays,
      estimatedTotalInr,
      purpose: purpose ? String(purpose).trim() : undefined,
      status: 'pending',
      paymentStatus: 'unpaid',
      statusUpdatedAt: new Date(),
    });

    return res.status(201).json({ success: true, data: doc });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'equipment'),
    });
  }
};

export const listRentalRequests = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const userOid = new mongoose.Types.ObjectId(String(user.id));
    const scope =
      req.query.scope === 'incoming'
        ? 'incoming'
        : req.query.scope === 'outgoing'
          ? 'outgoing'
          : 'all';

    const filter: any =
      scope === 'incoming'
        ? { ownerId: userOid }
        : scope === 'outgoing'
          ? { renterId: userOid }
          : { $or: [{ renterId: userOid }, { ownerId: userOid }] };

    const docs = await EquipmentRentalRequest.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.status(200).json({ success: true, data: docs });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'equipment') });
  }
};

export const updateRentalRequestStatus = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid rental request ID.' });
    }
    const { status, ownerNote } = req.body || {};
    const targetStatus = String(status || '');
    if (!['approved', 'rejected', 'cancelled', 'completed'].includes(targetStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid rental request status.' });
    }

    const requestDoc: any = await EquipmentRentalRequest.findById(id);
    if (!requestDoc) {
      return res.status(404).json({ success: false, message: 'Rental request not found.' });
    }

    const isRenter = String(requestDoc.renterId) === String(user.id);
    const isOwner = String(requestDoc.ownerId) === String(user.id);
    const isAdmin = isRealAdmin(user);

    if (targetStatus === 'cancelled') {
      if (!isRenter && !isAdmin) {
        return res.status(403).json({
          success: false,
          message: 'Only the renter can cancel this request.',
        });
      }
      if (!['pending', 'approved'].includes(requestDoc.status)) {
        return res.status(400).json({
          success: false,
          message: 'Only pending or approved requests can be cancelled.',
        });
      }
    } else if (['approved', 'rejected', 'completed'].includes(targetStatus)) {
      if (!isOwner && !isAdmin) {
        return res.status(403).json({
          success: false,
          message: 'Only the equipment owner can update this request status.',
        });
      }
      if (targetStatus === 'approved' || targetStatus === 'rejected') {
        if (requestDoc.status !== 'pending') {
          return res.status(400).json({
            success: false,
            message: 'Only pending requests can be approved or rejected.',
          });
        }
      }
      if (targetStatus === 'completed' && requestDoc.status !== 'approved') {
        return res.status(400).json({
          success: false,
          message: 'Only approved bookings can be marked completed.',
        });
      }
      if (targetStatus === 'approved') {
        // Shared equipment-level serialization lock + overlap recheck + atomic approval.
        // Uses a MongoDB Atlas replica-set transaction when connected, preventing write-skew/phantom overlaps.
        const runApproval = async (session: any) => {
          const opt = session ? { session } : {};
          const lockedEq: any = await EquipmentListing.findOneAndUpdate(
            {
              _id: requestDoc.equipmentId,
              status: 'active',
              availabilityStatus: 'available',
            },
            { $inc: { reservationVersion: 1 } },
            { new: true, ...opt }
          );
          if (!lockedEq) {
            return { code: 409, message: 'Equipment is no longer available for booking.' };
          }
          const conflictQuery = EquipmentRentalRequest.findOne(
            {
              _id: { $ne: requestDoc._id },
              equipmentId: requestDoc.equipmentId,
              status: 'approved',
              startDate: { $lte: requestDoc.endDate },
              endDate: { $gte: requestDoc.startDate },
            },
            null,
            opt
          );
          const conflict = await conflictQuery.lean();
          if (conflict) {
            return {
              code: 409,
              message: 'Cannot approve: date range conflicts with an existing approved booking.',
            };
          }
          const approvePayload: any = { status: 'approved', statusUpdatedAt: new Date() };
          if (ownerNote !== undefined && (isOwner || isAdmin)) {
            approvePayload.ownerNote = String(ownerNote).trim();
          }
          const approved: any = await EquipmentRentalRequest.findOneAndUpdate(
            { _id: requestDoc._id, status: 'pending' },
            { $set: approvePayload },
            { new: true, ...opt }
          );
          if (!approved) {
            return {
              code: 409,
              message: 'Concurrent update detected. Please refresh and try again.',
            };
          }
          return { code: 200, data: approved };
        };

        let approvalResult: { code: number; message?: string; data?: any } = {
          code: 409,
          message: 'Concurrent update detected. Please refresh and try again.',
        };
        if (mongoose.connection.readyState === 1 && typeof mongoose.startSession === 'function') {
          const session = await mongoose.startSession();
          try {
            await session.withTransaction(async () => {
              approvalResult = await runApproval(session);
              if (approvalResult.code !== 200) {
                throw new Error('__ROLLBACK_APPROVAL__');
              }
            });
          } catch (txErr: any) {
            if (txErr?.message !== '__ROLLBACK_APPROVAL__') {
              // Fallback for standalone/mocked topologies that do not support multi-document transactions
              approvalResult = await runApproval(null);
            }
          } finally {
            await session.endSession();
          }
        } else {
          approvalResult = await runApproval(null);
        }

        if (approvalResult.code !== 200) {
          return res.status(approvalResult.code).json({
            success: false,
            message: approvalResult.message,
          });
        }
        return res.status(200).json({ success: true, data: approvalResult.data });
      }
    }

    // Use atomic status guard so two concurrent approvals cannot silently overwrite each other
    const updatePayload: any = { status: targetStatus, statusUpdatedAt: new Date() };
    if (ownerNote !== undefined && (isOwner || isAdmin)) {
      updatePayload.ownerNote = String(ownerNote).trim();
    }
    const updated: any = await EquipmentRentalRequest.findOneAndUpdate(
      { _id: requestDoc._id, status: requestDoc.status },
      { $set: updatePayload },
      { new: true }
    );
    if (!updated) {
      return res.status(409).json({
        success: false,
        message: 'Concurrent update detected. Please refresh and try again.',
      });
    }

    return res.status(200).json({ success: true, data: updated });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'equipment'),
    });
  }
};

export const recordRentalExpense = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    const { farmId, actualAmount, notes } = req.body || {};
    if (!mongoose.isValidObjectId(id) || !farmId || !mongoose.isValidObjectId(String(farmId))) {
      return res.status(400).json({
        success: false,
        message: 'Valid rental request ID and farmId are required.',
      });
    }
    const rental: any = await EquipmentRentalRequest.findById(id);
    if (!rental)
      return res.status(404).json({ success: false, message: 'Rental request not found.' });
    if (String(rental.renterId) !== String(user.id) && !isRealAdmin(user)) {
      return res
        .status(403)
        .json({ success: false, message: 'Forbidden: renter access required.' });
    }
    if (!['approved', 'completed'].includes(rental.status)) {
      return res.status(400).json({
        success: false,
        message: 'Only approved or completed rentals can be recorded as an actual expense.',
      });
    }
    if (rental.paymentStatus === 'recorded_in_finance') {
      return res.status(409).json({
        success: false,
        message: 'This rental has already been recorded in Finance.',
      });
    }
    const farm: any = await Farm.findById(String(farmId)).lean();
    if (!farm || !isOwnerOrAdmin(farm.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: farm access denied.' });
    }
    const amount = Number(actualAmount);
    if (!Number.isFinite(amount) || amount < 0) {
      return res
        .status(400)
        .json({ success: false, message: 'Actual amount must be non-negative.' });
    }
    const expense: any = await FarmExpense.create({
      ownerId: farm.ownerId,
      farmId: farm._id,
      category: 'equipment_rental',
      description: `Equipment rental: ${rental.equipmentNameSnapshot} (${rental.durationDays}d)`,
      amount: Math.round(amount * 100) / 100,
      transactionDate: new Date(),
      notes: notes ? String(notes).trim() : undefined,
      sourceType: 'equipment_rental',
      sourceId: rental._id,
      provenance: 'farmer_entered',
    });

    rental.paymentStatus = 'recorded_in_finance';
    rental.financeExpenseId = expense._id;
    await rental.save();
    return res.status(201).json({ success: true, data: { rental, expense } });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'equipment'),
    });
  }
};
