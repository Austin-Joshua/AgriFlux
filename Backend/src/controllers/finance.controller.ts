import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Farm from '../../../Database/Models/Farm';
import FarmExpense from '../../../Database/Models/FarmExpense';
import InventoryItem from '../../../Database/Models/InventoryItem';
import HarvestRevenue from '../../../Database/Models/HarvestRevenue';
import { isDBConnected } from '../config/db';
import { isOwnerOrAdmin } from '../middleware/auth';
import { safeErr } from '../utils/errors';

const ensureDB = (res: Response): boolean => {
  if (!isDBConnected && mongoose.connection.readyState !== 1) {
    res.status(503).json({ success: false, message: 'Persistent database unavailable.' });
    return false;
  }
  return true;
};

export const getFinanceSummary = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const ownerOid = new mongoose.Types.ObjectId(String(user.id));
    const [expenses, revenues, inventory] = await Promise.all([
      FarmExpense.find({ ownerId: ownerOid }).sort({ transactionDate: -1 }).limit(100).lean(),
      HarvestRevenue.find({ ownerId: ownerOid }).sort({ saleDate: -1 }).limit(100).lean(),
      InventoryItem.find({ ownerId: ownerOid }).sort({ name: 1 }).limit(100).lean(),
    ]);

    const totalExpenses = expenses.reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
    const actualRevenue = revenues
      .filter((r: any) => r.status === 'actual')
      .reduce((s: number, r: any) => s + Number(r.totalAmount || 0), 0);
    const estimatedRevenue = revenues
      .filter((r: any) => r.status === 'estimated')
      .reduce((s: number, r: any) => s + Number(r.totalAmount || 0), 0);
    const lowStockCount = inventory.filter(
      (i: any) => i.lowStockThreshold > 0 && i.quantity <= i.lowStockThreshold
    ).length;

    return res.status(200).json({
      success: true,
      data: {
        summary: {
          totalExpenses: Math.round(totalExpenses * 100) / 100,
          actualRevenue: Math.round(actualRevenue * 100) / 100,
          estimatedRevenue: Math.round(estimatedRevenue * 100) / 100,
          netRecordedMargin: Math.round((actualRevenue - totalExpenses) * 100) / 100,
          lowStockCount,
          currency: 'INR',
        },
        expenses,
        revenues,
        inventory,
      },
    });
  } catch (err: unknown) {
    return res.status(500).json({
      success: false,
      message: safeErr(err, 'Failed to load finance summary.', 'finance'),
    });
  }
};

export const createExpense = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const {
      farmId,
      category,
      description,
      amount,
      transactionDate,
      supplier,
      quantity,
      unit,
      notes,
    } = req.body || {};
    if (
      !farmId ||
      !mongoose.isValidObjectId(String(farmId)) ||
      !description ||
      amount === undefined
    ) {
      return res.status(400).json({
        success: false,
        message: 'Valid farmId, description, and non-negative amount are required.',
      });
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount < 0) {
      return res.status(400).json({ success: false, message: 'Amount must be non-negative.' });
    }
    const farm: any = await Farm.findById(String(farmId)).lean();
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found.' });
    if (!isOwnerOrAdmin(farm.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: farm access denied.' });
    }
    const parsedQty =
      quantity !== undefined && quantity !== null && quantity !== '' ? Number(quantity) : null;
    if (parsedQty !== null && (!Number.isFinite(parsedQty) || parsedQty < 0)) {
      return res
        .status(400)
        .json({ success: false, message: 'Quantity must be a non-negative finite number.' });
    }
    const txDate = transactionDate ? new Date(transactionDate) : new Date();
    if (Number.isNaN(txDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid transactionDate.' });
    }
    const doc = await FarmExpense.create({
      ownerId: farm.ownerId,
      farmId: farm._id,
      category: category || 'other',
      description: String(description).trim(),
      amount: numAmount,
      transactionDate: txDate,
      supplier: supplier ? String(supplier).trim() : undefined,
      quantity: parsedQty,
      unit: unit ? String(unit).trim() : null,
      notes: notes ? String(notes).trim() : undefined,
      provenance: 'farmer_entered',
    });
    return res.status(201).json({ success: true, data: doc });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'finance'),
    });
  }
};

export const createRevenue = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const { farmId, crop, quantity, unit, pricePerUnit, buyer, saleDate, status, notes } =
      req.body || {};
    if (!farmId || !mongoose.isValidObjectId(String(farmId)) || !crop || !unit) {
      return res.status(400).json({
        success: false,
        message: 'Valid farmId, crop, quantity, unit, and pricePerUnit are required.',
      });
    }
    const qty = Number(quantity);
    const price = Number(pricePerUnit);
    if (!Number.isFinite(qty) || qty < 0 || !Number.isFinite(price) || price < 0) {
      return res.status(400).json({
        success: false,
        message: 'Quantity and pricePerUnit must be non-negative numbers.',
      });
    }
    const farm: any = await Farm.findById(String(farmId)).lean();
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found.' });
    if (!isOwnerOrAdmin(farm.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: farm access denied.' });
    }
    const parsedSaleDate = saleDate ? new Date(saleDate) : new Date();
    if (Number.isNaN(parsedSaleDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid saleDate.' });
    }
    const doc = await HarvestRevenue.create({
      ownerId: farm.ownerId,
      farmId: farm._id,
      crop: String(crop).trim(),
      quantity: qty,
      unit: String(unit).trim(),
      pricePerUnit: price,
      totalAmount: Math.round(qty * price * 100) / 100,
      buyer: buyer ? String(buyer).trim() : undefined,
      saleDate: parsedSaleDate,
      status: status === 'estimated' ? 'estimated' : 'actual',
      notes: notes ? String(notes).trim() : undefined,
      provenance: 'farmer_entered',
    });
    return res.status(201).json({ success: true, data: doc });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'finance'),
    });
  }
};

export const createInventoryItem = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const { name, category, quantity, unit, lowStockThreshold, note } = req.body || {};
    if (!name || !unit) {
      return res.status(400).json({ success: false, message: 'Item name and unit are required.' });
    }
    const qty = Number(quantity ?? 0);
    if (!Number.isFinite(qty) || qty < 0) {
      return res.status(400).json({ success: false, message: 'Quantity must be non-negative.' });
    }
    const parsedThreshold =
      lowStockThreshold !== undefined && lowStockThreshold !== null && lowStockThreshold !== ''
        ? Number(lowStockThreshold)
        : 0;
    if (!Number.isFinite(parsedThreshold) || parsedThreshold < 0) {
      return res.status(400).json({
        success: false,
        message: 'lowStockThreshold must be a non-negative finite number.',
      });
    }
    const doc = await InventoryItem.create({
      ownerId: new mongoose.Types.ObjectId(String(user.id)),
      name: String(name).trim(),
      category: category || 'input',
      quantity: qty,
      unit: String(unit).trim(),
      lowStockThreshold: parsedThreshold,
      movements:
        qty > 0
          ? [
              {
                type: 'addition',
                quantityDelta: qty,
                note: note || 'Initial stock',
                recordedAt: new Date(),
              },
            ]
          : [],
      provenance: 'farmer_entered',
    });
    return res.status(201).json({ success: true, data: doc });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'finance'),
    });
  }
};

export const recordStockMovement = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const itemId = String(req.params.itemId);
    if (!mongoose.isValidObjectId(itemId)) {
      return res.status(400).json({ success: false, message: 'Invalid itemId.' });
    }
    const item = await InventoryItem.findById(itemId);
    if (!item)
      return res.status(404).json({ success: false, message: 'Inventory item not found.' });
    if (!isOwnerOrAdmin(item.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: item access denied.' });
    }
    const { type, quantity, note } = req.body || {};
    const q = Number(quantity);
    if (!['addition', 'consumption', 'adjustment'].includes(type) || !Number.isFinite(q)) {
      return res.status(400).json({
        success: false,
        message: 'Valid movement type and finite quantity are required.',
      });
    }
    const delta = type === 'consumption' ? -Math.abs(q) : type === 'addition' ? Math.abs(q) : q;
    const nextQty = item.quantity + delta;
    if (nextQty < 0) {
      return res.status(400).json({
        success: false,
        message: 'Insufficient stock for this consumption/adjustment.',
      });
    }
    item.quantity = Math.round(nextQty * 1000) / 1000;
    item.movements.push({
      type,
      quantityDelta: delta,
      note: note ? String(note).trim() : undefined,
      recordedAt: new Date(),
    });
    await item.save();
    return res.status(200).json({ success: true, data: item });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'finance'),
    });
  }
};
