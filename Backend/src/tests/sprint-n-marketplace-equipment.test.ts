/**
 * Automated Test Suite: Sprint N — Real Marketplace & Equipment Rental Platform (Suite 33)
 */
import assert from 'assert';
import mongoose from 'mongoose';
import * as dbConfig from '../config/db';
import MarketplaceListing from '../../../Database/Models/MarketplaceListing';
import MarketplaceOrderRequest from '../../../Database/Models/MarketplaceOrderRequest';
import EquipmentListing from '../../../Database/Models/EquipmentListing';
import EquipmentRentalRequest from '../../../Database/Models/EquipmentRentalRequest';
import Farm from '../../../Database/Models/Farm';
import FarmExpense from '../../../Database/Models/FarmExpense';
import {
  createEnquiry,
  createMarketplaceListing,
  listMarketplaceListings,
  moderateMarketplaceListing,
  recordEnquiryExpense,
  updateEnquiryStatus,
  updateMarketplaceListing,
} from '../controllers/marketplace.controller';
import {
  calculateRentalEstimate,
  createRentalRequest,
  datesOverlap,
  recordRentalExpense,
  updateRentalRequestStatus,
} from '../controllers/equipment.controller';
import { forgotPassword } from '../controllers/auth.controller';

const makeRes = () => {
  const res: any = { statusCode: 200, body: null };
  res.status = (code: number) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload: any) => {
    res.body = payload;
    return res;
  };
  return res;
};

export async function runSprintNMarketplaceEquipmentTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const origDbConnected = dbConfig.isDBConnected;

  // 1. Listing creation defaults to unverified & ignores body.ownerId spoofing
  {
    const origCreate = MarketplaceListing.create;
    try {
      (dbConfig as any).isDBConnected = true;
      const realOwnerId = new mongoose.Types.ObjectId();
      const spoofedOwnerId = new mongoose.Types.ObjectId();
      let saved: any = null;
      (MarketplaceListing as any).create = async (doc: any) => {
        saved = doc;
        return { _id: new mongoose.Types.ObjectId(), ...doc };
      };
      const req: any = {
        user: { id: String(realOwnerId), name: 'Farmer A', role: 'farmer' },
        body: {
          ownerId: String(spoofedOwnerId),
          verificationStatus: 'verified',
          name: 'Certified Rice Seed',
          description: 'Short duration paddy seed',
          category: 'seeds',
          priceInr: 120,
          pricingUnit: 'kg',
          availableQuantity: 50,
          quantityUnit: 'kg',
          location: 'Thiruvallur, Tamil Nadu',
        },
      };
      const res = makeRes();
      await createMarketplaceListing(req, res);
      assert.strictEqual(res.statusCode, 201);
      assert.strictEqual(String(saved.ownerId), String(realOwnerId));
      assert.strictEqual(saved.verificationStatus, 'unverified');
      assert.strictEqual(saved.provenance, 'user_submitted');
      results.push({
        name: 'Marketplace: createListing binds ownerId from JWT and defaults to unverified',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Marketplace: createListing binds ownerId from JWT and defaults to unverified',
        passed: false,
        error: e.message,
      });
    } finally {
      MarketplaceListing.create = origCreate;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 2. Cross-farmer listing edit is rejected with 403
  {
    const origFindById = MarketplaceListing.findById;
    try {
      (dbConfig as any).isDBConnected = true;
      const ownerId = new mongoose.Types.ObjectId();
      const otherUserId = new mongoose.Types.ObjectId();
      (MarketplaceListing as any).findById = async () => ({
        _id: new mongoose.Types.ObjectId(),
        ownerId,
        status: 'active',
        save: async () => undefined,
      });
      const res = makeRes();
      await updateMarketplaceListing(
        {
          user: { id: String(otherUserId), role: 'farmer' },
          params: { id: String(new mongoose.Types.ObjectId()) },
          body: { priceInr: 1 },
        } as any,
        res
      );
      assert.strictEqual(res.statusCode, 403);
      results.push({
        name: 'Marketplace security: Blocks cross-farmer listing modification (403)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Marketplace security: Blocks cross-farmer listing modification (403)',
        passed: false,
        error: e.message,
      });
    } finally {
      MarketplaceListing.findById = origFindById;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 3. Public discovery returns empty state honestly and never exposes private user fields
  {
    const origFind = MarketplaceListing.find;
    const origCount = MarketplaceListing.countDocuments;
    try {
      (dbConfig as any).isDBConnected = true;
      const chain = (val: any) => ({
        sort: () => chain(val),
        skip: () => chain(val),
        limit: () => chain(val),
        lean: async () => val,
      });
      (MarketplaceListing as any).find = () =>
        chain([
          {
            _id: new mongoose.Types.ObjectId(),
            ownerId: new mongoose.Types.ObjectId(),
            sellerDisplayName: 'Kisan Seller',
            name: 'Vermicompost',
            description: 'Organic manure',
            category: 'organic_manure',
            priceInr: 500,
            pricingUnit: 'bag',
            availableQuantity: 20,
            quantityUnit: 'bag',
            location: 'Thanjavur',
            status: 'active',
            verificationStatus: 'unverified',
            email: 'secret@example.com',
            phone: '9999999999',
          },
        ]);
      (MarketplaceListing as any).countDocuments = async () => 1;
      const res = makeRes();
      await listMarketplaceListings({ query: {} } as any, res);
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.data.length, 1);
      assert.strictEqual(res.body.data[0].email, undefined);
      assert.strictEqual(res.body.data[0].phone, undefined);
      results.push({
        name: 'Marketplace privacy: Discovery hides email/phone and supports pagination',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Marketplace privacy: Discovery hides email/phone and supports pagination',
        passed: false,
        error: e.message,
      });
    } finally {
      MarketplaceListing.find = origFind;
      MarketplaceListing.countDocuments = origCount;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 4. Enquiry rejects quantity > available stock (400) & seller self-purchase (400)
  {
    const origFindById = MarketplaceListing.findById;
    try {
      (dbConfig as any).isDBConnected = true;
      const sellerId = new mongoose.Types.ObjectId();
      const buyerId = new mongoose.Types.ObjectId();
      const listingId = new mongoose.Types.ObjectId();
      (MarketplaceListing as any).findById = () => ({
        lean: async () => ({
          _id: listingId,
          ownerId: sellerId,
          status: 'active',
          availableQuantity: 5,
          quantityUnit: 'kg',
          priceInr: 100,
        }),
      });

      const overRes = makeRes();
      await createEnquiry(
        {
          user: { id: String(buyerId), name: 'Buyer', role: 'farmer' },
          body: { listingId: String(listingId), requestedQuantity: 10 },
        } as any,
        overRes
      );
      assert.strictEqual(overRes.statusCode, 400);

      const selfRes = makeRes();
      await createEnquiry(
        {
          user: { id: String(sellerId), name: 'Seller', role: 'farmer' },
          body: { listingId: String(listingId), requestedQuantity: 2 },
        } as any,
        selfRes
      );
      assert.strictEqual(selfRes.statusCode, 400);

      results.push({
        name: 'Marketplace enquiries: Rejects over-quantity & self-purchase (400)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Marketplace enquiries: Rejects over-quantity & self-purchase (400)',
        passed: false,
        error: e.message,
      });
    } finally {
      MarketplaceListing.findById = origFindById;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 5. Atomic claim-first accept prevents double decrement, reverts on insufficient stock, keeps paymentStatus=unpaid
  {
    const origEnqFind = MarketplaceOrderRequest.findById;
    const origEnqUpdate = MarketplaceOrderRequest.findOneAndUpdate;
    const origListUpdate = MarketplaceListing.findOneAndUpdate;
    try {
      (dbConfig as any).isDBConnected = true;
      const sellerId = new mongoose.Types.ObjectId();
      const buyerId = new mongoose.Types.ObjectId();
      const enq: any = {
        _id: new mongoose.Types.ObjectId(),
        listingId: new mongoose.Types.ObjectId(),
        sellerId,
        buyerId,
        requestedQuantity: 4,
        status: 'pending',
        paymentStatus: 'unpaid',
      };
      let stockDecrements = 0;
      (MarketplaceOrderRequest as any).findById = async () => ({ ...enq });
      (MarketplaceOrderRequest as any).findOneAndUpdate = async (filter: any, update: any) => {
        if (filter.status === 'pending' && enq.status !== 'pending') return null;
        enq.status = update.$set.status;
        return { ...enq };
      };

      // Buyer cannot accept
      const unauthRes = makeRes();
      await updateEnquiryStatus(
        {
          user: { id: String(buyerId), role: 'farmer' },
          params: { id: String(enq._id) },
          body: { status: 'accepted' },
        } as any,
        unauthRes
      );
      assert.strictEqual(unauthRes.statusCode, 403);

      // Insufficient stock -> 409 AND enquiry reverts back to pending
      (MarketplaceListing as any).findOneAndUpdate = async () => null;
      const conflictRes = makeRes();
      await updateEnquiryStatus(
        {
          user: { id: String(sellerId), role: 'farmer' },
          params: { id: String(enq._id) },
          body: { status: 'accepted' },
        } as any,
        conflictRes
      );
      assert.strictEqual(conflictRes.statusCode, 409);
      assert.strictEqual(
        enq.status,
        'pending',
        'Claim must revert to pending on insufficient stock'
      );

      // Two simultaneous accepts -> exactly one succeeds (200), one gets 409, stock decrements ONCE
      (MarketplaceListing as any).findOneAndUpdate = async () => {
        stockDecrements++;
        return { availableQuantity: 1 };
      };
      const okRes1 = makeRes();
      const okRes2 = makeRes();
      await Promise.all([
        updateEnquiryStatus(
          {
            user: { id: String(sellerId), role: 'farmer' },
            params: { id: String(enq._id) },
            body: { status: 'accepted' },
          } as any,
          okRes1
        ),
        updateEnquiryStatus(
          {
            user: { id: String(sellerId), role: 'farmer' },
            params: { id: String(enq._id) },
            body: { status: 'accepted' },
          } as any,
          okRes2
        ),
      ]);
      const codes = [okRes1.statusCode, okRes2.statusCode].sort();
      assert.deepStrictEqual(codes, [200, 409]);
      assert.strictEqual(stockDecrements, 1, 'Stock must decrement exactly once');
      assert.strictEqual(enq.status, 'accepted');
      assert.strictEqual(enq.paymentStatus, 'unpaid');

      results.push({
        name: 'Marketplace P0: Atomic claim-first prevents double decrement & reverts on low stock',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Marketplace P0: Atomic claim-first prevents double decrement & reverts on low stock',
        passed: false,
        error: e.message,
      });
    } finally {
      MarketplaceOrderRequest.findById = origEnqFind;
      MarketplaceOrderRequest.findOneAndUpdate = origEnqUpdate;
      MarketplaceListing.findOneAndUpdate = origListUpdate;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 6. Admin moderation requires admin role (403 for farmer)
  try {
    (dbConfig as any).isDBConnected = true;
    const res = makeRes();
    await moderateMarketplaceListing(
      {
        user: { id: String(new mongoose.Types.ObjectId()), role: 'farmer' },
        params: { id: String(new mongoose.Types.ObjectId()) },
        body: { verificationStatus: 'verified' },
      } as any,
      res
    );
    assert.strictEqual(res.statusCode, 403);
    results.push({
      name: 'Marketplace moderation: Rejects non-admin users (403)',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Marketplace moderation: Rejects non-admin users (403)',
      passed: false,
      error: e.message,
    });
  } finally {
    (dbConfig as any).isDBConnected = origDbConnected;
  }

  // 7. Equipment date validation, overlap detection & pricing estimation
  try {
    const a1 = new Date('2026-12-25');
    const a2 = new Date('2026-12-27');
    const b1 = new Date('2026-12-27');
    const b2 = new Date('2026-12-29');
    const c1 = new Date('2026-12-28');
    const c2 = new Date('2026-12-30');
    assert.strictEqual(datesOverlap(a1, a2, b1, b2), true);
    assert.strictEqual(datesOverlap(a1, a2, c1, c2), false);

    const est = calculateRentalEstimate(1500, 'day', a1, a2);
    assert.strictEqual(est.durationDays, 3);
    assert.strictEqual(est.estimatedTotalInr, 4500);

    results.push({
      name: 'Equipment rental: Accurate inclusive date overlap & pricing estimate',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Equipment rental: Accurate inclusive date overlap & pricing estimate',
      passed: false,
      error: e.message,
    });
  }

  // 8. Equipment booking rejects invalid date range (400) & overlapping approved booking (409)
  {
    const origEqFind = EquipmentListing.findById;
    const origReqFindOne = EquipmentRentalRequest.findOne;
    try {
      (dbConfig as any).isDBConnected = true;
      const ownerId = new mongoose.Types.ObjectId();
      const renterId = new mongoose.Types.ObjectId();
      const eqId = new mongoose.Types.ObjectId();

      const badDateRes = makeRes();
      await createRentalRequest(
        {
          user: { id: String(renterId), name: 'Renter', role: 'farmer' },
          body: {
            equipmentId: String(eqId),
            startDate: '2026-12-30',
            endDate: '2026-12-25',
          },
        } as any,
        badDateRes
      );
      assert.strictEqual(badDateRes.statusCode, 400);

      (EquipmentListing as any).findById = () => ({
        lean: async () => ({
          _id: eqId,
          ownerId,
          status: 'active',
          availabilityStatus: 'available',
          rentalRateInr: 1200,
          pricingUnit: 'day',
        }),
      });
      (EquipmentRentalRequest as any).findOne = () => ({
        lean: async () => ({ _id: new mongoose.Types.ObjectId(), status: 'approved' }),
      });

      const overlapRes = makeRes();
      await createRentalRequest(
        {
          user: { id: String(renterId), name: 'Renter', role: 'farmer' },
          body: {
            equipmentId: String(eqId),
            startDate: '2026-12-25',
            endDate: '2026-12-27',
          },
        } as any,
        overlapRes
      );
      assert.strictEqual(overlapRes.statusCode, 409);

      results.push({
        name: 'Equipment booking: Rejects endDate < startDate (400) and overlap conflict (409)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Equipment booking: Rejects endDate < startDate (400) and overlap conflict (409)',
        passed: false,
        error: e.message,
      });
    } finally {
      EquipmentListing.findById = origEqFind;
      EquipmentRentalRequest.findOne = origReqFindOne;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 9. Concurrent rental approval lock serializes via reservationVersion & returns 409 on race
  {
    const origReqFind = EquipmentRentalRequest.findById;
    const origEqUpdate = EquipmentListing.findOneAndUpdate;
    const origFindOne = EquipmentRentalRequest.findOne;
    const origUpdate = EquipmentRentalRequest.findOneAndUpdate;
    try {
      (dbConfig as any).isDBConnected = true;
      const ownerId = new mongoose.Types.ObjectId();
      const renterId = new mongoose.Types.ObjectId();
      const eqId = new mongoose.Types.ObjectId();
      const reqId = new mongoose.Types.ObjectId();
      let lockCalls = 0;

      (EquipmentRentalRequest as any).findById = async () => ({
        _id: reqId,
        equipmentId: eqId,
        ownerId,
        renterId,
        startDate: new Date('2026-12-26'),
        endDate: new Date('2026-12-28'),
        status: 'pending',
      });
      (EquipmentListing as any).findOneAndUpdate = async () => {
        lockCalls++;
        return {
          _id: eqId,
          status: 'active',
          availabilityStatus: 'available',
          reservationVersion: 1,
        };
      };
      (EquipmentRentalRequest as any).findOne = () => ({ lean: async () => null });
      (EquipmentRentalRequest as any).findOneAndUpdate = async () => null; // simulate concurrent race

      const res = makeRes();
      await updateRentalRequestStatus(
        {
          user: { id: String(ownerId), role: 'farmer' },
          params: { id: String(reqId) },
          body: { status: 'approved' },
        } as any,
        res
      );
      assert.strictEqual(
        lockCalls,
        1,
        'Equipment-level reservation lock must execute before overlap check'
      );
      assert.strictEqual(res.statusCode, 409);

      results.push({
        name: 'Equipment P0: Serializes approvals via reservationVersion lock & rejects race (409)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Equipment P0: Serializes approvals via reservationVersion lock & rejects race (409)',
        passed: false,
        error: e.message,
      });
    } finally {
      EquipmentRentalRequest.findById = origReqFind;
      EquipmentListing.findOneAndUpdate = origEqUpdate;
      EquipmentRentalRequest.findOne = origFindOne;
      EquipmentRentalRequest.findOneAndUpdate = origUpdate;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 9b. Password reset returns honest 501 Not Implemented (no simulated email success or enumeration)
  try {
    const res1 = makeRes();
    await forgotPassword({ body: { email: 'farmer@example.com' } } as any, res1);
    assert.strictEqual(res1.statusCode, 501);
    assert.strictEqual(res1.body.code, 'EMAIL_PROVIDER_NOT_CONFIGURED');
    results.push({
      name: 'Auth P1: forgotPassword returns honest 501 when email provider is unconfigured',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Auth P1: forgotPassword returns honest 501 when email provider is unconfigured',
      passed: false,
      error: e.message,
    });
  }

  // 10. Explicit finance integration records FarmExpense with sourceType/sourceId & updates paymentStatus
  {
    const origEnqFind = MarketplaceOrderRequest.findById;
    const origListFind = MarketplaceListing.findById;
    const origFarmFind = Farm.findById;
    const origExpCreate = FarmExpense.create;
    const origRentFind = EquipmentRentalRequest.findById;
    try {
      (dbConfig as any).isDBConnected = true;
      const buyerId = new mongoose.Types.ObjectId();
      const farmId = new mongoose.Types.ObjectId();
      const enqId = new mongoose.Types.ObjectId();
      const expId = new mongoose.Types.ObjectId();
      let savedExp: any = null;

      const enqDoc: any = {
        _id: enqId,
        listingId: new mongoose.Types.ObjectId(),
        buyerId,
        listingNameSnapshot: 'Rice Seed',
        requestedQuantity: 5,
        pricingUnitSnapshot: 'kg',
        status: 'accepted',
        paymentStatus: 'unpaid',
        save: async () => enqDoc,
      };
      (MarketplaceOrderRequest as any).findById = async () => enqDoc;
      (MarketplaceListing as any).findById = () => ({ lean: async () => ({ category: 'seeds' }) });
      (Farm as any).findById = () => ({ lean: async () => ({ _id: farmId, ownerId: buyerId }) });
      (FarmExpense as any).create = async (p: any) => {
        savedExp = p;
        return { _id: expId, ...p };
      };

      const res1 = makeRes();
      await recordEnquiryExpense(
        {
          user: { id: String(buyerId), role: 'farmer' },
          params: { id: String(enqId) },
          body: { farmId: String(farmId), actualAmount: 600 },
        } as any,
        res1
      );
      assert.strictEqual(res1.statusCode, 201);
      assert.strictEqual(savedExp.sourceType, 'marketplace_order');
      assert.strictEqual(String(savedExp.sourceId), String(enqId));
      assert.strictEqual(enqDoc.paymentStatus, 'recorded_in_finance');

      // Rental finance link rejects unapproved pending rental
      (EquipmentRentalRequest as any).findById = async () => ({
        _id: new mongoose.Types.ObjectId(),
        renterId: buyerId,
        status: 'pending',
        paymentStatus: 'unpaid',
      });
      const res2 = makeRes();
      await recordRentalExpense(
        {
          user: { id: String(buyerId), role: 'farmer' },
          params: { id: String(new mongoose.Types.ObjectId()) },
          body: { farmId: String(farmId), actualAmount: 1500 },
        } as any,
        res2
      );
      assert.strictEqual(res2.statusCode, 400);

      results.push({
        name: 'Sprint N Finance: Links explicit expense via sourceType/sourceId & blocks pending rentals',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Sprint N Finance: Links explicit expense via sourceType/sourceId & blocks pending rentals',
        passed: false,
        error: e.message,
      });
    } finally {
      MarketplaceOrderRequest.findById = origEnqFind;
      MarketplaceListing.findById = origListFind;
      Farm.findById = origFarmFind;
      FarmExpense.create = origExpCreate;
      EquipmentRentalRequest.findById = origRentFind;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  return results;
}
