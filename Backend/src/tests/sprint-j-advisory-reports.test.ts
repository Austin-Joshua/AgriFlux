/**
 * Automated Test Suite: Sprint J — Farmer Advisory Reports & PDF Generation (Suite 30)
 */
import assert from 'assert';
import mongoose from 'mongoose';
import Report from '../../../Database/Models/Report';
import * as dbConfig from '../config/db';
import {
  buildReportFromRecords,
  generateReportPdfBuffer,
} from '../services/advisory-report.service';
import { downloadReportPdf, getReportById } from '../controllers/report.controller';

export async function runSprintJAdvisoryReportsTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. QA disease assessments & QA-field satellite observations are excluded; legacy unclassified preserved
  try {
    const qaFieldId = new mongoose.Types.ObjectId();
    const realFieldId = new mongoose.Types.ObjectId();
    const farmId = new mongoose.Types.ObjectId();

    const report = buildReportFromRecords({
      reportType: 'comprehensive',
      farms: [{ _id: farmId, name: 'Test Farm', location: 'Thanjavur', region: 'Tamil Nadu' }],
      fields: [
        {
          _id: qaFieldId,
          farmId,
          name: 'QA Field',
          fieldCode: 'qa-01',
          areaHectares: 2,
          verificationStatus: 'qa_test',
        },
        {
          _id: realFieldId,
          farmId,
          name: 'Real Plot',
          fieldCode: 'field-01',
          areaHectares: 1.5,
          cropType: 'Rice',
          verificationStatus: 'farmer_confirmed',
        },
      ],
      assessments: [
        {
          _id: new mongoose.Types.ObjectId(),
          classification: 'qa_test',
          status: 'inconclusive',
          confidence: 0.348,
          modelVersion: 'efficientnet_b0-paddy-v1',
          createdAt: new Date().toISOString(),
        },
        {
          _id: new mongoose.Types.ObjectId(),
          // legacy unclassified -> must be preserved!
          status: 'ok',
          predictedClass: 'blast',
          confidence: 0.91,
          modelVersion: 'efficientnet_b0-paddy-v1',
          createdAt: new Date().toISOString(),
        },
      ],
      observations: [
        {
          _id: new mongoose.Types.ObjectId(),
          fieldId: qaFieldId,
          acquisitionDate: '2026-11-20T00:00:00Z',
          tileId: 'T44PLV',
          ndvi: { mean: 0.113, median: 0.093 },
          cloudCoveragePercentage: 0.05,
          sampleCount: 200,
        },
      ],
      marketPrices: [
        {
          _id: new mongoose.Types.ObjectId(),
          crop: 'Paddy(Common)',
          market: 'Thanjavur',
          modalPrice: 2300,
          unit: 'Quintal',
          date: '2026-12-20T00:00:00Z',
          sourceProvider: 'agmarknet_data_gov_in',
        },
      ],
      weatherCacheCount: 16,
    });

    const diseaseSec = report.sections.find((s) => s.id === 'disease');
    assert.strictEqual(diseaseSec?.available, true);
    assert.strictEqual(diseaseSec?.rows.length, 1, 'QA disease assessment must be excluded');
    const satSec = report.sections.find((s) => s.id === 'satellite');
    assert.strictEqual(satSec?.available, false, 'QA-field satellite obs must be excluded');
    assert.strictEqual(report.status, 'partial', 'Report with unavailable section must be partial');
    assert.ok(report.sources.some((s) => s.url.includes('tnau.ac.in')));
    results.push({
      name: 'Report builder: Excludes QA disease/satellite records, keeps legacy docs, marks partial honestly',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Report builder: Excludes QA disease/satellite records, keeps legacy docs, marks partial honestly',
      passed: false,
      error: e.message,
    });
  }

  // 2. Generates genuine valid multi-page PDF binary (%PDF- header, %%EOF trailer, >1 page)
  try {
    const manyRows = Array.from({ length: 85 }, (_, i) => ({
      label: `Row ${i + 1}`,
      value: `Verified observation sample #${i + 1} — Rice (Kuruvai)`,
    }));
    const pdfBuffer = await generateReportPdfBuffer({
      reportType: 'comprehensive',
      title: 'Comprehensive Farm Intelligence Report',
      generatedAt: new Date().toISOString(),
      reportVersion: 'agriflux-report-v1',
      farmId: null,
      fieldId: null,
      farmName: 'Test Farm',
      fieldName: null,
      status: 'partial',
      includedSections: ['farm_profile'],
      sourceRecordIds: ['farm:1'],
      provenanceSummary: '1 source record referenced; QA records excluded.',
      sections: [
        {
          id: 'farm_profile',
          title: 'Multi-Page Table Test Section',
          available: true,
          statusNote: '85 rows',
          summary: 'Verifies clean PDFKit pagination across multiple pages.',
          rows: manyRows,
          bullets: ['Confirmed automatic page breaks and page numbering.'],
        },
      ],
      limitations: ['Test limitation note.'],
      sources: [{ title: 'TNAU Agritech Portal', url: 'https://agritech.tnau.ac.in/' }],
    });

    assert.ok(pdfBuffer.length > 2000, 'PDF buffer must be non-trivial');
    assert.strictEqual(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');
    const tail = pdfBuffer.subarray(pdfBuffer.length - 32).toString('ascii');
    assert.ok(tail.includes('%%EOF'), 'PDF must end with %%EOF marker');
    const pageMatches = pdfBuffer.toString('latin1').match(/\/Type\s*\/Page\b/g) || [];
    assert.ok(pageMatches.length >= 2, `Expected multi-page PDF, got ${pageMatches.length} pages`);
    results.push({
      name: 'PDF generator: Produces valid multi-page %PDF- binary with %%EOF trailer',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'PDF generator: Produces valid multi-page %PDF- binary with %%EOF trailer',
      passed: false,
      error: e.message,
    });
  }

  // 3. Cross-farmer report access blocked (403) on both JSON and PDF download
  {
    const origFindById = Report.findById;
    const origConn = (dbConfig as any).isDBConnected;
    const origReady = mongoose.connection.readyState;
    try {
      Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

      const ownerA = new mongoose.Types.ObjectId();
      const farmerB = new mongoose.Types.ObjectId();
      const reportId = String(new mongoose.Types.ObjectId());
      (Report as any).findById = () => ({
        lean: async () => ({ _id: reportId, userId: ownerA, type: 'farm_profile', title: 'Test' }),
      });

      const invoke = async (handler: any, uid: string) => {
        let status = 200;
        const res: any = {
          status(c: number) {
            status = c;
            return this;
          },
          json() {
            return this;
          },
          setHeader() {},
          send() {
            return this;
          },
        };
        await handler({ params: { reportId }, user: { id: uid, role: 'farmer' } } as any, res);
        return status;
      };

      assert.strictEqual(await invoke(getReportById, String(farmerB)), 403);
      assert.strictEqual(await invoke(downloadReportPdf, String(farmerB)), 403);
      assert.strictEqual(await invoke(getReportById, String(ownerA)), 200);
      results.push({
        name: 'Report security: Blocks cross-farmer JSON & PDF access with 403',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Report security: Blocks cross-farmer JSON & PDF access with 403',
        passed: false,
        error: e.message,
      });
    } finally {
      Report.findById = origFindById;
      Object.defineProperty(dbConfig, 'isDBConnected', { value: origConn, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', {
        value: origReady,
        configurable: true,
      });
    }
  }

  return results;
}
