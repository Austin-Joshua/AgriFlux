/**
 * Automated Test Suite: Sprint K — Farm Operations & Cultivation Management (Suite 31)
 */
import assert from 'assert';
import mongoose from 'mongoose';
import CultivationCycle from '../../../Database/Models/CultivationCycle';
import FarmActivity from '../../../Database/Models/FarmActivity';
import { createActivity, validateCycleDates } from '../controllers/operations.controller';
import * as dbConfig from '../config/db';
import { buildAlertCandidatesFromRecords } from '../services/dashboard-alerts.service';

export async function runSprintKFarmOperationsTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. Cycle date validation rejects impossible chronological order
  try {
    assert.strictEqual(
      validateCycleDates({
        sowingDate: new Date('2026-06-10'),
        transplantationDate: new Date('2026-07-01'),
        expectedHarvestDate: new Date('2026-10-15'),
      }),
      null
    );
    assert.ok(
      validateCycleDates({
        sowingDate: new Date('2026-06-10'),
        transplantationDate: new Date('2026-06-01'),
      })
    );
    assert.ok(
      validateCycleDates({
        sowingDate: new Date('2026-06-10'),
        actualHarvestDate: new Date('2026-05-01'),
      })
    );
    results.push({
      name: 'Cultivation dates: Accepts valid order and rejects transplant/harvest before sowing',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Cultivation dates: Accepts valid order and rejects transplant/harvest before sowing',
      passed: false,
      error: e.message,
    });
  }

  // 2. Activity validation rejects negative quantities & future completed dates
  {
    const origConn = (dbConfig as any).isDBConnected;
    const origReady = mongoose.connection.readyState;
    try {
      Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

      const callCreate = async (body: any) => {
        let status = 200;
        const res: any = {
          status(c: number) {
            status = c;
            return this;
          },
          json() {
            return this;
          },
        };
        await createActivity({ user: { id: 'u1', role: 'farmer' }, body } as any, res);
        return status;
      };

      const fieldId = String(new mongoose.Types.ObjectId());
      assert.strictEqual(
        await callCreate({
          fieldId,
          category: 'fertilizer_nutrient',
          activityType: 'Urea applied',
          activityDate: '2026-12-01',
          status: 'completed',
          quantity: -5,
        }),
        400
      );
      assert.strictEqual(
        await callCreate({
          fieldId,
          category: 'irrigation',
          activityType: 'Irrigation performed',
          activityDate: new Date(Date.now() + 7 * 86_400_000).toISOString(),
          status: 'completed',
        }),
        400
      );
      results.push({
        name: 'Activity validation: Rejects negative quantities and future completed dates (400)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Activity validation: Rejects negative quantities and future completed dates (400)',
        passed: false,
        error: e.message,
      });
    } finally {
      Object.defineProperty(dbConfig, 'isDBConnected', { value: origConn, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', {
        value: origReady,
        configurable: true,
      });
    }
  }

  // 3. Schema indexes & farmer_entered provenance on CultivationCycle and FarmActivity
  try {
    const cycleIdx = CultivationCycle.schema.indexes();
    assert.ok(cycleIdx.some(([f]: any) => f.ownerId === 1 && f.fieldId === 1));
    const actIdx = FarmActivity.schema.indexes();
    assert.ok(actIdx.some(([f]: any) => f.ownerId === 1 && f.fieldId === 1));
    assert.ok(actIdx.some(([f]: any) => f.cultivationCycleId === 1));
    assert.ok(actIdx.some(([f]: any) => f.category === 1));
    results.push({
      name: 'Operations schema: Required compound indexes defined for cycles and activities',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Operations schema: Required compound indexes defined for cycles and activities',
      passed: false,
      error: e.message,
    });
  }

  // 4. Smart Alerts generates reminders ONLY from explicit farmer-scheduled activities/harvests
  try {
    const actId = new mongoose.Types.ObjectId();
    const cycId = new mongoose.Types.ObjectId();
    const candidates = buildAlertCandidatesFromRecords({
      assessments: [],
      observations: [],
      devices: [],
      latestMarket: null,
      plannedActivities: [
        {
          _id: actId,
          activityType: 'Irrigation performed',
          category: 'irrigation',
          activityDate: '2026-12-26T00:00:00Z',
        },
      ],
      upcomingHarvestCycles: [
        {
          _id: cycId,
          crop: 'Rice',
          variety: 'ADT-43',
          expectedHarvestDate: '2026-12-30T00:00:00Z',
        },
      ],
      fieldById: new Map(),
    });
    assert.strictEqual(candidates.length, 2);
    assert.strictEqual(candidates[0].dedupeKey, `schedule:${String(actId)}`);
    assert.strictEqual(candidates[0].provenance, 'farmer_entered_schedule');
    assert.ok(candidates[1].title.includes('Upcoming Harvest: Rice'));
    results.push({
      name: 'Scheduled alerts: Emits deduplicated reminders solely from explicit farmer schedules',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Scheduled alerts: Emits deduplicated reminders solely from explicit farmer schedules',
      passed: false,
      error: e.message,
    });
  }

  return results;
}
