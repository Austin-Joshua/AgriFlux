import { Request, Response } from 'express';
import mongoose from 'mongoose';
import MarketplaceListing from '../../../Database/Models/MarketplaceListing';
import MarketplaceOrderRequest from '../../../Database/Models/MarketplaceOrderRequest';
import Farm from '../../../Database/Models/Farm';
import FarmExpense, { ExpenseCategory } from '../../../Database/Models/FarmExpense';
import { isDBConnected } from '../config/db';
import { escapeRegExp, isOwnerOrAdmin, isRealAdmin } from '../middleware/auth';
import { safeErr } from '../utils/errors';

const MARKETPLACE_CATEGORIES = [
  'seeds',
  'fertilizers',
  'organic_manure',
  'crop_protection',
  'farm_tools',
  'agricultural_machinery',
  'irrigation_equipment',
  'agricultural_services',
  'other',
];

const ensureDB = (res: Response): boolean => {
  if (!isDBConnected && mongoose.connection.readyState !== 1) {
    res.status(503).json({ success: false, message: 'Persistent database unavailable.' });
    return false;
  }
  return true;
};

const sanitizePublicListing = (doc: any) => ({
  _id: doc._id,
  sellerDisplayName: doc.sellerDisplayName,
  name: doc.name,
  description: doc.description,
  category: doc.category,
  brand: doc.brand || null,
  varietyOrSpec: doc.varietyOrSpec || null,
  priceInr: doc.priceInr,
  pricingUnit: doc.pricingUnit,
  availableQuantity: doc.availableQuantity,
  quantityUnit: doc.quantityUnit,
  location: doc.location,
  state: doc.state || null,
  district: doc.district || null,
  imageUrl: doc.imageUrl || null,
  status: doc.status,
  verificationStatus: doc.verificationStatus || 'unverified',
  provenance: doc.provenance || 'user_submitted',
  ownerId: doc.ownerId,
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

const mapCategoryToExpense = (cat: string): ExpenseCategory => {
  if (cat === 'seeds') return 'seeds';
  if (cat === 'fertilizers' || cat === 'organic_manure') return 'fertilizer';
  if (cat === 'crop_protection') return 'crop_protection';
  if (cat === 'irrigation_equipment') return 'irrigation';
  if (cat === 'agricultural_machinery' || cat === 'farm_tools') return 'machinery';
  return 'other';
};

export const listMarketplaceListings = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const location = typeof req.query.location === 'string' ? req.query.location.trim() : '';
    const minPrice = req.query.minPrice !== undefined ? Number(req.query.minPrice) : null;
    const maxPrice = req.query.maxPrice !== undefined ? Number(req.query.maxPrice) : null;
    const inStockOnly = req.query.inStockOnly === 'true';
    const sortBy = typeof req.query.sort === 'string' ? req.query.sort : 'latest';
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '12'), 10) || 12));

    const filter: any = { status: 'active', verificationStatus: { $ne: 'rejected' } };
    if (category && category !== 'all' && MARKETPLACE_CATEGORIES.includes(category)) {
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
        { brand: { $regex: escaped, $options: 'i' } },
      ];
    }
    if (minPrice !== null && Number.isFinite(minPrice) && minPrice >= 0) {
      filter.priceInr = { ...(filter.priceInr || {}), $gte: minPrice };
    }
    if (maxPrice !== null && Number.isFinite(maxPrice) && maxPrice >= 0) {
      filter.priceInr = { ...(filter.priceInr || {}), $lte: maxPrice };
    }
    if (inStockOnly) {
      filter.availableQuantity = { $gt: 0 };
    }

    const sortSpec: any =
      sortBy === 'price_asc'
        ? { priceInr: 1, createdAt: -1 }
        : sortBy === 'price_desc'
          ? { priceInr: -1, createdAt: -1 }
          : { createdAt: -1 };

    const [items, total] = await Promise.all([
      MarketplaceListing.find(filter)
        .sort(sortSpec)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      MarketplaceListing.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: items.map(sanitizePublicListing),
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
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'marketplace') });
  }
};

export const getMarketplaceListingById = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid listing ID.' });
    }
    const doc: any = await MarketplaceListing.findById(id).lean();
    if (!doc || doc.status === 'archived') {
      return res.status(404).json({ success: false, message: 'Listing not found.' });
    }
    const user = (req as any).user;
    if (doc.status !== 'active' && !isOwnerOrAdmin(doc.ownerId, user)) {
      return res.status(404).json({ success: false, message: 'Listing not available.' });
    }
    return res.status(200).json({ success: true, data: sanitizePublicListing(doc) });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'marketplace') });
  }
};

export const getMyMarketplaceListings = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const ownerOid = new mongoose.Types.ObjectId(String(user.id));
    const items = await MarketplaceListing.find({ ownerId: ownerOid })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.status(200).json({ success: true, data: items.map(sanitizePublicListing) });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'marketplace') });
  }
};

export const createMarketplaceListing = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const {
      name,
      description,
      category,
      brand,
      varietyOrSpec,
      priceInr,
      pricingUnit,
      availableQuantity,
      quantityUnit,
      location,
      state,
      district,
    } = req.body || {};

    if (!name || !description || !category || !pricingUnit || !quantityUnit || !location) {
      return res.status(400).json({
        success: false,
        message:
          'Name, description, category, pricingUnit, quantityUnit, and location are required.',
      });
    }
    if (!MARKETPLACE_CATEGORIES.includes(String(category))) {
      return res.status(400).json({ success: false, message: 'Invalid marketplace category.' });
    }
    const price = Number(priceInr);
    const qty = Number(availableQuantity);
    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(qty) || qty < 0) {
      return res.status(400).json({
        success: false,
        message: 'Price and available quantity must be non-negative numbers.',
      });
    }

    const doc = await MarketplaceListing.create({
      ownerId: new mongoose.Types.ObjectId(String(user.id)),
      sellerDisplayName: String(user.name || 'Registered Farmer').trim(),
      name: String(name).trim(),
      description: String(description).trim(),
      category: String(category),
      brand: brand ? String(brand).trim() : undefined,
      varietyOrSpec: varietyOrSpec ? String(varietyOrSpec).trim() : undefined,
      priceInr: Math.round(price * 100) / 100,
      pricingUnit: String(pricingUnit).trim(),
      availableQuantity: Math.round(qty * 1000) / 1000,
      quantityUnit: String(quantityUnit).trim(),
      location: String(location).trim(),
      state: state ? String(state).trim() : undefined,
      district: district ? String(district).trim() : undefined,
      status: 'active',
      verificationStatus: 'unverified',
      provenance: 'user_submitted',
    });

    return res.status(201).json({ success: true, data: sanitizePublicListing(doc) });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'marketplace'),
    });
  }
};

export const updateMarketplaceListing = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid listing ID.' });
    }
    const listing: any = await MarketplaceListing.findById(id);
    if (!listing) return res.status(404).json({ success: false, message: 'Listing not found.' });
    if (!isOwnerOrAdmin(listing.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: listing access denied.' });
    }
    if (listing.status === 'archived') {
      return res
        .status(400)
        .json({ success: false, message: 'Archived listings cannot be edited.' });
    }

    const body = req.body || {};
    if (body.name !== undefined) listing.name = String(body.name).trim();
    if (body.description !== undefined) listing.description = String(body.description).trim();
    if (body.category !== undefined) {
      if (!MARKETPLACE_CATEGORIES.includes(String(body.category))) {
        return res.status(400).json({ success: false, message: 'Invalid marketplace category.' });
      }
      listing.category = String(body.category);
    }
    if (body.brand !== undefined) listing.brand = String(body.brand).trim();
    if (body.varietyOrSpec !== undefined) listing.varietyOrSpec = String(body.varietyOrSpec).trim();
    if (body.priceInr !== undefined) {
      const p = Number(body.priceInr);
      if (!Number.isFinite(p) || p < 0) {
        return res.status(400).json({ success: false, message: 'Price must be non-negative.' });
      }
      listing.priceInr = Math.round(p * 100) / 100;
    }
    if (body.availableQuantity !== undefined) {
      const q = Number(body.availableQuantity);
      if (!Number.isFinite(q) || q < 0) {
        return res.status(400).json({ success: false, message: 'Quantity must be non-negative.' });
      }
      listing.availableQuantity = Math.round(q * 1000) / 1000;
    }
    if (body.pricingUnit !== undefined) listing.pricingUnit = String(body.pricingUnit).trim();
    if (body.quantityUnit !== undefined) listing.quantityUnit = String(body.quantityUnit).trim();
    if (body.location !== undefined) listing.location = String(body.location).trim();
    if (body.status !== undefined) {
      if (!['active', 'paused'].includes(String(body.status))) {
        return res.status(400).json({ success: false, message: 'Invalid status update.' });
      }
      listing.status = String(body.status);
    }

    await listing.save();
    return res.status(200).json({ success: true, data: sanitizePublicListing(listing) });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'marketplace'),
    });
  }
};

export const archiveMarketplaceListing = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid listing ID.' });
    }
    const listing: any = await MarketplaceListing.findById(id);
    if (!listing) return res.status(404).json({ success: false, message: 'Listing not found.' });
    if (!isOwnerOrAdmin(listing.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: listing access denied.' });
    }
    listing.status = 'archived';
    await listing.save();
    return res.status(200).json({ success: true, data: sanitizePublicListing(listing) });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'marketplace'),
    });
  }
};

export const moderateMarketplaceListing = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    if (!isRealAdmin(user)) {
      return res.status(403).json({ success: false, message: 'Admin privileges required.' });
    }
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid listing ID.' });
    }
    const { verificationStatus } = req.body || {};
    if (!['unverified', 'verified', 'rejected'].includes(String(verificationStatus))) {
      return res.status(400).json({ success: false, message: 'Invalid verificationStatus.' });
    }
    const listing: any = await MarketplaceListing.findById(id);
    if (!listing) return res.status(404).json({ success: false, message: 'Listing not found.' });
    listing.verificationStatus = String(verificationStatus);
    await listing.save();
    return res.status(200).json({ success: true, data: sanitizePublicListing(listing) });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'marketplace'),
    });
  }
};

export const createEnquiry = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const { listingId, requestedQuantity, message } = req.body || {};
    if (!listingId || !mongoose.isValidObjectId(String(listingId))) {
      return res.status(400).json({ success: false, message: 'Valid listingId is required.' });
    }
    const qty = Number(requestedQuantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Requested quantity must be greater than zero.',
      });
    }
    const listing: any = await MarketplaceListing.findById(String(listingId)).lean();
    if (!listing || listing.status !== 'active') {
      return res.status(404).json({ success: false, message: 'Active listing not found.' });
    }
    if (String(listing.ownerId) === String(user.id)) {
      return res.status(400).json({
        success: false,
        message: 'You cannot submit a purchase enquiry on your own listing.',
      });
    }
    if (qty > Number(listing.availableQuantity)) {
      return res.status(400).json({
        success: false,
        message: `Requested quantity exceeds available stock (${listing.availableQuantity} ${listing.quantityUnit}).`,
      });
    }

    const doc = await MarketplaceOrderRequest.create({
      listingId: listing._id,
      sellerId: listing.ownerId,
      buyerId: new mongoose.Types.ObjectId(String(user.id)),
      buyerDisplayName: String(user.name || 'Registered Farmer').trim(),
      listingNameSnapshot: listing.name,
      unitPriceInrSnapshot: listing.priceInr,
      pricingUnitSnapshot: listing.pricingUnit,
      requestedQuantity: Math.round(qty * 1000) / 1000,
      estimatedTotalInr: Math.round(qty * Number(listing.priceInr) * 100) / 100,
      message: message ? String(message).trim() : undefined,
      status: 'pending',
      paymentStatus: 'unpaid',
      statusUpdatedAt: new Date(),
    });

    return res.status(201).json({ success: true, data: doc });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'marketplace'),
    });
  }
};

export const listEnquiries = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const userOid = new mongoose.Types.ObjectId(String(user.id));
    const roleFilter =
      req.query.scope === 'incoming'
        ? 'incoming'
        : req.query.scope === 'outgoing'
          ? 'outgoing'
          : 'all';

    const filter: any =
      roleFilter === 'incoming'
        ? { sellerId: userOid }
        : roleFilter === 'outgoing'
          ? { buyerId: userOid }
          : { $or: [{ buyerId: userOid }, { sellerId: userOid }] };

    const docs = await MarketplaceOrderRequest.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.status(200).json({ success: true, data: docs });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'marketplace') });
  }
};

export const updateEnquiryStatus = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid enquiry ID.' });
    }
    const { status, sellerNote } = req.body || {};
    const targetStatus = String(status || '');
    if (!['accepted', 'rejected', 'cancelled', 'fulfilled'].includes(targetStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid enquiry status.' });
    }

    const enquiry: any = await MarketplaceOrderRequest.findById(id);
    if (!enquiry) return res.status(404).json({ success: false, message: 'Enquiry not found.' });

    const isBuyer = String(enquiry.buyerId) === String(user.id);
    const isSeller = String(enquiry.sellerId) === String(user.id);
    const isAdmin = isRealAdmin(user);

    if (targetStatus === 'cancelled') {
      if (!isBuyer && !isAdmin) {
        return res.status(403).json({
          success: false,
          message: 'Only the buyer can cancel this enquiry.',
        });
      }
      if (enquiry.status !== 'pending') {
        return res.status(400).json({
          success: false,
          message: 'Only pending enquiries can be cancelled.',
        });
      }
    } else if (['accepted', 'rejected', 'fulfilled'].includes(targetStatus)) {
      if (!isSeller && !isAdmin) {
        return res.status(403).json({
          success: false,
          message: 'Only the seller can update this enquiry status.',
        });
      }
      if (targetStatus === 'accepted' || targetStatus === 'rejected') {
        if (enquiry.status !== 'pending') {
          return res.status(400).json({
            success: false,
            message: 'Only pending enquiries can be accepted or rejected.',
          });
        }
      }
      if (targetStatus === 'fulfilled' && enquiry.status !== 'accepted') {
        return res.status(400).json({
          success: false,
          message: 'Only accepted enquiries can be marked fulfilled.',
        });
      }
      if (targetStatus === 'accepted') {
        const now = new Date();
        const claimSet: any = { status: 'accepted', statusUpdatedAt: now };
        if (sellerNote !== undefined && (isSeller || isAdmin)) {
          claimSet.sellerNote = String(sellerNote).trim();
        }
        // Step 1: Atomically claim pending enquiry FIRST so two concurrent accepts can never both decrement stock.
        const claimed: any = await MarketplaceOrderRequest.findOneAndUpdate(
          { _id: enquiry._id, status: 'pending' },
          { $set: claimSet },
          { new: true }
        );
        if (!claimed) {
          return res.status(409).json({
            success: false,
            message: 'Enquiry has already been processed by a concurrent request.',
          });
        }
        // Step 2: Conditionally decrement listing stock exactly once. Revert claim if stock is insufficient.
        const listing: any = await MarketplaceListing.findOneAndUpdate(
          {
            _id: claimed.listingId,
            status: 'active',
            availableQuantity: { $gte: claimed.requestedQuantity },
          },
          { $inc: { availableQuantity: -claimed.requestedQuantity } },
          { new: true }
        );
        if (!listing) {
          await MarketplaceOrderRequest.findOneAndUpdate(
            { _id: claimed._id, status: 'accepted' },
            { $set: { status: 'pending', statusUpdatedAt: now } }
          );
          return res.status(409).json({
            success: false,
            message: 'Listing is no longer active or has insufficient available quantity.',
          });
        }
        return res.status(200).json({ success: true, data: claimed });
      }
    }

    const nextSet: any = { status: targetStatus, statusUpdatedAt: new Date() };
    if (sellerNote !== undefined && (isSeller || isAdmin)) {
      nextSet.sellerNote = String(sellerNote).trim();
    }
    const updated: any = await MarketplaceOrderRequest.findOneAndUpdate(
      { _id: enquiry._id, status: enquiry.status },
      { $set: nextSet },
      { new: true }
    );
    if (!updated) {
      return res.status(409).json({
        success: false,
        message: 'Enquiry status changed concurrently. Please refresh and retry.',
      });
    }
    return res.status(200).json({ success: true, data: updated });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'marketplace'),
    });
  }
};

export const recordEnquiryExpense = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    const { farmId, actualAmount, notes } = req.body || {};
    if (!mongoose.isValidObjectId(id) || !farmId || !mongoose.isValidObjectId(String(farmId))) {
      return res.status(400).json({
        success: false,
        message: 'Valid enquiry ID and farmId are required.',
      });
    }
    const enquiry: any = await MarketplaceOrderRequest.findById(id);
    if (!enquiry) return res.status(404).json({ success: false, message: 'Enquiry not found.' });
    if (String(enquiry.buyerId) !== String(user.id) && !isRealAdmin(user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: buyer access required.' });
    }
    if (!['accepted', 'fulfilled'].includes(enquiry.status)) {
      return res.status(400).json({
        success: false,
        message: 'Only accepted or fulfilled enquiries can be recorded as an actual expense.',
      });
    }
    if (enquiry.paymentStatus === 'recorded_in_finance') {
      return res.status(409).json({
        success: false,
        message: 'This enquiry has already been recorded in Finance.',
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
    const listing: any = await MarketplaceListing.findById(enquiry.listingId).lean();
    const expense: any = await FarmExpense.create({
      ownerId: farm.ownerId,
      farmId: farm._id,
      category: mapCategoryToExpense(listing?.category || 'other'),
      description: `Marketplace purchase: ${enquiry.listingNameSnapshot}`,
      amount: Math.round(amount * 100) / 100,
      transactionDate: new Date(),
      quantity: enquiry.requestedQuantity,
      unit: enquiry.pricingUnitSnapshot,
      notes: notes ? String(notes).trim() : undefined,
      sourceType: 'marketplace_order',
      sourceId: enquiry._id,
      provenance: 'farmer_entered',
    });

    enquiry.paymentStatus = 'recorded_in_finance';
    enquiry.financeExpenseId = expense._id;
    await enquiry.save();
    return res.status(201).json({ success: true, data: { enquiry, expense } });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'marketplace'),
    });
  }
};
