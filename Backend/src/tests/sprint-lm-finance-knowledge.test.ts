/**
 * Automated Test Suite: Sprint L & M — Finance, Inventory & Knowledge Centre (Suite 32)
 */
import assert from 'assert';
import mongoose from 'mongoose';
import * as dbConfig from '../config/db';
import Farm from '../../../Database/Models/Farm';
import FarmExpense from '../../../Database/Models/FarmExpense';
import HarvestRevenue from '../../../Database/Models/HarvestRevenue';
import InventoryItem from '../../../Database/Models/InventoryItem';
import {
  createExpense,
  createRevenue,
  recordStockMovement,
} from '../controllers/finance.controller';
import knowledgeRouter from '../routes/knowledge.routes';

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

export async function runSprintLMFinanceKnowledgeTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const origDbConnected = dbConfig.isDBConnected;

  // 1. createExpense rejects negative amounts with 400
  try {
    (dbConfig as any).isDBConnected = true;
    const req: any = {
      user: { id: String(new mongoose.Types.ObjectId()), role: 'farmer' },
      body: {
        farmId: String(new mongoose.Types.ObjectId()),
        description: 'Urea bag',
        amount: -250,
      },
    };
    const res = makeRes();
    await createExpense(req, res);
    assert.strictEqual(res.statusCode, 400);
    results.push({
      name: 'Sprint L: createExpense rejects negative amount (400)',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sprint L: createExpense rejects negative amount (400)',
      passed: false,
      error: e.message,
    });
  } finally {
    (dbConfig as any).isDBConnected = origDbConnected;
  }

  // 2. createExpense enforces cross-farmer ownership (403)
  {
    const origFindById = Farm.findById;
    try {
      (dbConfig as any).isDBConnected = true;
      const otherOwnerId = new mongoose.Types.ObjectId();
      const farmId = new mongoose.Types.ObjectId();
      (Farm as any).findById = () => ({
        lean: async () => ({ _id: farmId, ownerId: otherOwnerId, name: 'Other Farm' }),
      });
      const req: any = {
        user: { id: String(new mongoose.Types.ObjectId()), role: 'farmer' },
        body: { farmId: String(farmId), description: 'Seed', amount: 500 },
      };
      const res = makeRes();
      await createExpense(req, res);
      assert.strictEqual(res.statusCode, 403);
      results.push({
        name: 'Sprint L: createExpense blocks cross-farmer access (403)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Sprint L: createExpense blocks cross-farmer access (403)',
        passed: false,
        error: e.message,
      });
    } finally {
      Farm.findById = origFindById;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 3. createExpense persists valid farmer_entered expense with 201
  {
    const origFindById = Farm.findById;
    const origCreate = FarmExpense.create;
    try {
      (dbConfig as any).isDBConnected = true;
      const ownerId = new mongoose.Types.ObjectId();
      const farmId = new mongoose.Types.ObjectId();
      let savedPayload: any = null;
      (Farm as any).findById = () => ({
        lean: async () => ({ _id: farmId, ownerId, name: 'My Farm' }),
      });
      (FarmExpense as any).create = async (payload: any) => {
        savedPayload = payload;
        return { _id: new mongoose.Types.ObjectId(), ...payload };
      };
      const req: any = {
        user: { id: String(ownerId), role: 'farmer' },
        body: {
          farmId: String(farmId),
          category: 'fertilizer',
          description: 'DAP 50kg',
          amount: 1350,
        },
      };
      const res = makeRes();
      await createExpense(req, res);
      assert.strictEqual(res.statusCode, 201);
      assert.strictEqual(savedPayload.provenance, 'farmer_entered');
      assert.strictEqual(savedPayload.amount, 1350);
      results.push({
        name: 'Sprint L: createExpense records valid expense with farmer_entered provenance',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Sprint L: createExpense records valid expense with farmer_entered provenance',
        passed: false,
        error: e.message,
      });
    } finally {
      Farm.findById = origFindById;
      FarmExpense.create = origCreate;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 4. createRevenue computes totalAmount server-side and keeps estimated vs actual distinct
  {
    const origFindById = Farm.findById;
    const origCreate = HarvestRevenue.create;
    try {
      (dbConfig as any).isDBConnected = true;
      const ownerId = new mongoose.Types.ObjectId();
      const farmId = new mongoose.Types.ObjectId();
      let savedPayload: any = null;
      (Farm as any).findById = () => ({
        lean: async () => ({ _id: farmId, ownerId, name: 'My Farm' }),
      });
      (HarvestRevenue as any).create = async (payload: any) => {
        savedPayload = payload;
        return { _id: new mongoose.Types.ObjectId(), ...payload };
      };
      const req: any = {
        user: { id: String(ownerId), role: 'farmer' },
        body: {
          farmId: String(farmId),
          crop: 'Rice',
          quantity: 12.5,
          unit: 'quintal',
          pricePerUnit: 2300,
          status: 'estimated',
          totalAmount: 999999, // client attempt to spoof total must be ignored
        },
      };
      const res = makeRes();
      await createRevenue(req, res);
      assert.strictEqual(res.statusCode, 201);
      assert.strictEqual(savedPayload.totalAmount, 28750);
      assert.strictEqual(savedPayload.status, 'estimated');
      results.push({
        name: 'Sprint L: createRevenue computes totalAmount server-side & preserves estimated status',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Sprint L: createRevenue computes totalAmount server-side & preserves estimated status',
        passed: false,
        error: e.message,
      });
    } finally {
      Farm.findById = origFindById;
      HarvestRevenue.create = origCreate;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 5. recordStockMovement rejects consumption exceeding stock (400) & records valid movement
  {
    const origFindById = InventoryItem.findById;
    try {
      (dbConfig as any).isDBConnected = true;
      const ownerId = new mongoose.Types.ObjectId();
      const itemId = new mongoose.Types.ObjectId();
      const mockItem: any = {
        _id: itemId,
        ownerId,
        quantity: 10,
        movements: [],
        save: async () => mockItem,
      };
      (InventoryItem as any).findById = async () => mockItem;

      // Over-consumption -> 400
      const badReq: any = {
        user: { id: String(ownerId), role: 'farmer' },
        params: { itemId: String(itemId) },
        body: { type: 'consumption', quantity: 15, note: 'Too much' },
      };
      const badRes = makeRes();
      await recordStockMovement(badReq, badRes);
      assert.strictEqual(badRes.statusCode, 400);
      assert.strictEqual(mockItem.quantity, 10);
      assert.strictEqual(mockItem.movements.length, 0);

      // Valid consumption -> 200 with movement ledger entry
      const okReq: any = {
        user: { id: String(ownerId), role: 'farmer' },
        params: { itemId: String(itemId) },
        body: { type: 'consumption', quantity: 4, note: 'Basal dressing' },
      };
      const okRes = makeRes();
      await recordStockMovement(okReq, okRes);
      assert.strictEqual(okRes.statusCode, 200);
      assert.strictEqual(mockItem.quantity, 6);
      assert.strictEqual(mockItem.movements.length, 1);
      assert.strictEqual(mockItem.movements[0].quantityDelta, -4);

      results.push({
        name: 'Sprint L: recordStockMovement enforces non-negative stock & appends ledger entry',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Sprint L: recordStockMovement enforces non-negative stock & appends ledger entry',
        passed: false,
        error: e.message,
      });
    } finally {
      InventoryItem.findById = origFindById;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  // 6. Sprint M: /api/knowledge serves real verified TNAU/FAO/ICAR corpus & supports search
  try {
    const layer: any = (knowledgeRouter as any).stack.find(
      (l: any) => l.route && l.route.path === '/' && l.route.methods.get
    );
    assert.ok(layer, 'GET / route should exist on knowledgeRouter');
    const handler = layer.route.stack[0].handle;

    const allRes = makeRes();
    handler({ query: {} }, allRes);
    assert.strictEqual(allRes.statusCode, 200);
    assert.strictEqual(allRes.body.success, true);
    assert.ok(allRes.body.count > 0, 'Corpus should contain verified guides');
    assert.ok(
      allRes.body.data.every((d: any) => d.title && d.source && d.content),
      'Every guide must include title, source, and content'
    );

    const searchRes = makeRes();
    handler({ query: { q: 'rice blast' } }, searchRes);
    assert.strictEqual(searchRes.statusCode, 200);
    assert.strictEqual(searchRes.body.success, true);
    assert.ok(searchRes.body.count > 0, 'Search for "rice blast" should return matches');

    results.push({
      name: 'Sprint M: GET /api/knowledge returns verified agricultural corpus & supports query filter',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sprint M: GET /api/knowledge returns verified agricultural corpus & supports query filter',
      passed: false,
      error: e.message,
    });
  }

  return results;
}
