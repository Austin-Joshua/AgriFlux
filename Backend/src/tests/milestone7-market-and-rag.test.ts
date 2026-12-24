/**
 * Automated Test Suite: Sprint C Market Providers & RAG Keyword Precision (Suite 22)
 */
import assert from 'assert';
import {
  getMarketProviderStatus,
  normalizeAgmarknetRecord,
  normalizeCedaRecord,
  queryMarketPrices,
} from '../services/market.service';
import { retrieveAgriculturalKnowledge } from '../services/assistant-knowledge';

export async function runMilestone7MarketAndRagTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. AGMARKNET & CEDA normalization preserve variety/grade and reject negative prices
  try {
    const ag = normalizeAgmarknetRecord({
      commodity: 'Paddy(Dhan)(Common)',
      variety: 'Sona Masuri',
      grade: 'FAQ',
      state: 'Tamil Nadu',
      district: 'Thanjavur',
      market: 'Thanjavur',
      arrival_date: '24/12/2026',
      min_price: '2100',
      max_price: '2400',
      modal_price: '2280',
    });
    assert.ok(ag);
    assert.strictEqual(ag.variety, 'Sona Masuri');
    assert.strictEqual(ag.grade, 'FAQ');
    assert.strictEqual(ag.sourceProvider, 'datagov_agmarknet');

    const ceda = normalizeCedaRecord({
      commodity_name: 'Rice',
      variety: 'Boiled',
      grade: 'Fine',
      state_name: 'Tamil Nadu',
      district_name: 'Madurai',
      market_name: 'Madurai',
      date: '2026-12-20T00:00:00Z',
      min_price: 3100,
      max_price: 3500,
      modal_price: 3300,
    });
    assert.ok(ceda);
    assert.strictEqual(ceda.date, '2026-12-20');
    assert.strictEqual(ceda.sourceProvider, 'ceda_agmarknet');
    assert.strictEqual(normalizeCedaRecord({ commodity_name: 'Rice', modal_price: -1 }), null);
    results.push({
      name: 'Market Providers: Normalizes AGMARKNET & CEDA records with variety/grade preserved',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Market Providers: Normalizes AGMARKNET & CEDA records with variety/grade preserved',
      passed: false,
      error: err.message,
    });
  }

  // 2. Unconfigured providers return honest unavailable state & forecastingAvailable=false
  try {
    const origDg = process.env.DATA_GOV_IN_API_KEY;
    const origCeda = process.env.CEDA_API_KEY;
    delete process.env.DATA_GOV_IN_API_KEY;
    delete process.env.CEDA_API_KEY;

    const status = getMarketProviderStatus();
    assert.strictEqual(status.datagovConfigured, false);
    assert.strictEqual(status.cedaConfigured, false);
    assert.strictEqual(status.forecastingAvailable, false);

    const res = await queryMarketPrices({ crop: 'Rice', state: 'Tamil Nadu', refresh: false });
    assert.strictEqual(res.isDataAvailable, false);
    assert.strictEqual(res.status, 'provider_unconfigured');
    assert.strictEqual(res.isStale, true);
    assert.strictEqual(res.data.length, 0);

    if (origDg !== undefined) process.env.DATA_GOV_IN_API_KEY = origDg;
    if (origCeda !== undefined) process.env.CEDA_API_KEY = origCeda;
    results.push({
      name: 'Market Honesty: Reports unconfigured providers, stale flag, and zero fabricated prices',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Market Honesty: Reports unconfigured providers, stale flag, and zero fabricated prices',
      passed: false,
      error: err.message,
    });
  }

  // 3. RAG short-keyword boundary precision micro-fix
  try {
    const physics = retrieveAgriculturalKnowledge('quantum physics spaceship');
    assert.strictEqual(physics.length, 0, 'Short keyword "ph" must NOT match "physics"');

    const soilPh = retrieveAgriculturalKnowledge('soil ph and phosphorus availability');
    assert.ok(soilPh.some((r) => r.id === 'icar-soil-health-03'));

    const taDisease = retrieveAgriculturalKnowledge('குலைநோய் blast நெல்');
    assert.ok(taDisease.some((r) => r.id === 'tnau-rice-diseases-08'));

    const market = retrieveAgriculturalKnowledge('mandi modal price rice');
    assert.ok(market.some((r) => r.id === 'agmarknet-market-09'));

    results.push({
      name: 'RAG Precision: Eliminates "ph"->"physics" false positive while keeping soil/Tamil/market recall',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'RAG Precision: Eliminates "ph"->"physics" false positive while keeping soil/Tamil/market recall',
      passed: false,
      error: err.message,
    });
  }

  return results;
}
