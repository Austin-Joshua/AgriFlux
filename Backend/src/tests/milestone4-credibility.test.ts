/**
 * Automated Test Suite: Phase 6–8 Credibility Sprint (Suite 19)
 * Verifies:
 * 1. Open-Meteo live forecast rejects missing/invalid coordinates (never hardcodes city)
 * 2. AGMARKNET market normalizer converts DD/MM/YYYY and validates numeric prices
 * 3. Market service returns honest provider_unconfigured state when DATA_GOV_IN_API_KEY is absent (zero fake prices)
 * 4. MarketPrice schema enforces unique { crop, market, date } deduplication index
 */
import assert from 'assert';
import MarketPrice from '../../../Database/Models/MarketPrice';
import { WeatherIngestionService } from '../services/weather-ingestion.service';
import { normalizeAgmarknetRecord, queryMarketPrices } from '../services/market.service';
import {
  getLiveWeatherForecast,
  getMarketPrices,
} from '../controllers/environmental-data.controller';

export async function runMilestone4CredibilityTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  const createMockRes = () => {
    const res: any = {
      statusCode: 200,
      jsonPayload: null,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(data: any) {
        this.jsonPayload = data;
        return this;
      },
    };
    return res;
  };

  // 1. Live weather rejects missing & invalid coordinates
  try {
    const missingRes = createMockRes();
    await getLiveWeatherForecast({ query: {} } as any, missingRes);
    assert.strictEqual(missingRes.statusCode, 400);

    const badRes = createMockRes();
    await getLiveWeatherForecast({ query: { lat: '999', lon: '79' } } as any, badRes);
    assert.strictEqual(badRes.statusCode, 400);

    let threw = false;
    try {
      await WeatherIngestionService.fetchLiveWeatherForecast(NaN, 79);
    } catch {
      threw = true;
    }
    assert.strictEqual(threw, true);

    results.push({
      name: 'Live Weather: Rejects missing/out-of-bounds/NaN coordinates (no hardcoded city)',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Live Weather: Rejects missing/out-of-bounds/NaN coordinates (no hardcoded city)',
      passed: false,
      error: err.message,
    });
  }

  // 2. AGMARKNET record normalization & invalid record rejection
  try {
    const norm = normalizeAgmarknetRecord({
      commodity: 'Paddy(Dhan)',
      variety: 'Sona Masuri',
      state: 'Tamil Nadu',
      district: 'Thanjavur',
      market: 'Thanjavur',
      arrival_date: '24/12/2026',
      min_price: '2100',
      max_price: '2450',
      modal_price: '2300',
    });
    assert.ok(norm);
    assert.strictEqual(norm.date, '2026-12-24');
    assert.strictEqual(norm.modalPrice, 2300);
    assert.strictEqual(norm.unit, 'INR/Quintal');

    const bad = normalizeAgmarknetRecord({ commodity: 'Rice', min_price: '-5' });
    assert.strictEqual(bad, null, 'Negative or incomplete AGMARKNET records must be rejected');

    results.push({
      name: 'Market Normalization: Parses DD/MM/YYYY and rejects negative/incomplete records',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Market Normalization: Parses DD/MM/YYYY and rejects negative/incomplete records',
      passed: false,
      error: err.message,
    });
  }

  // 3. Unconfigured AGMARKNET returns honest empty state (zero fabricated prices)
  try {
    const prevKey = process.env.DATA_GOV_IN_API_KEY;
    delete process.env.DATA_GOV_IN_API_KEY;

    const svcRes = await queryMarketPrices({ crop: 'Rice', refresh: false });
    assert.strictEqual(svcRes.isDataAvailable, false);
    assert.strictEqual(svcRes.classification, 'unavailable');
    assert.strictEqual(svcRes.data.length, 0);

    const apiRes = createMockRes();
    await getMarketPrices({ query: { crop: 'Rice' } } as any, apiRes);
    assert.strictEqual(apiRes.statusCode, 200);
    assert.strictEqual(apiRes.jsonPayload.isDataAvailable, false);
    assert.strictEqual(apiRes.jsonPayload.data.length, 0);

    if (prevKey !== undefined) process.env.DATA_GOV_IN_API_KEY = prevKey;

    results.push({
      name: 'Market Honesty: Unconfigured provider returns empty unavailable state (zero fake prices)',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Market Honesty: Unconfigured provider returns empty unavailable state (zero fake prices)',
      passed: false,
      error: err.message,
    });
  }

  // 4. MarketPrice schema unique deduplication index
  try {
    const idxs = MarketPrice.schema.indexes();
    const hasUnique = idxs.some(
      ([fields, opts]: any) =>
        fields?.crop === 1 && fields?.market === 1 && fields?.date === 1 && opts?.unique === true
    );
    assert.strictEqual(hasUnique, true, 'MarketPrice must enforce unique { crop, market, date }');
    results.push({
      name: 'Market Schema: Enforces unique { crop, market, date } deduplication index',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Market Schema: Enforces unique { crop, market, date } deduplication index',
      passed: false,
      error: err.message,
    });
  }

  return results;
}
