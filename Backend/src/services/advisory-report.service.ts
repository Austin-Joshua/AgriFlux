/**
 * Farmer Advisory Reports & PDF Generation Service (Sprint J)
 * -----------------------------------------------------------
 * - Uses ONLY actual persisted MongoDB records.
 * - Strictly excludes qa_test DiseaseAssessments and qa_test-field SatelliteObservations.
 * - Never invents observations, prices, forecasts, dosages, or trends from single observations.
 * - Produces genuine print-ready PDF binaries using PDFKit (zero headless browser overhead).
 */
import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import DiseaseAssessment from '../../../Database/Models/DiseaseAssessment';
import SatelliteObservation from '../../../Database/Models/SatelliteObservation';
import MarketPrice from '../../../Database/Models/MarketPrice';
import CultivationCycle from '../../../Database/Models/CultivationCycle';
import FarmActivity from '../../../Database/Models/FarmActivity';
import { getDiseaseAdvisory } from './disease-advisory.service';
import { getModelAndDataReadiness } from './predictive-intelligence.service';
import type { AdvisoryReportType } from '../../../Database/Models/Report';

export const REPORT_VERSION = 'agriflux-report-v1';

export interface ReportSection {
  id: string;
  title: string;
  available: boolean;
  statusNote: string;
  summary: string;
  rows: Array<{ label: string; value: string }>;
  bullets: string[];
}

export interface BuiltAdvisoryReport {
  reportType: AdvisoryReportType;
  title: string;
  generatedAt: string;
  reportVersion: string;
  farmId: string | null;
  fieldId: string | null;
  farmName: string | null;
  fieldName: string | null;
  status: 'complete' | 'partial';
  includedSections: string[];
  sourceRecordIds: string[];
  provenanceSummary: string;
  sections: ReportSection[];
  limitations: string[];
  sources: Array<{ title: string; url: string }>;
}

const REPORT_TITLES: Record<AdvisoryReportType, string> = {
  farm_profile: 'Farm Profile Report',
  disease_diagnosis: 'Crop Disease Diagnosis Report',
  satellite_observation: 'Satellite Observation Report',
  market_price: 'Market Price Report',
  action_plan: 'Crop Advisory & Action Plan',
  comprehensive: 'Comprehensive Farm Intelligence Report',
};

export function resolveSectionsForType(
  reportType: AdvisoryReportType,
  requestedSections?: string[]
): string[] {
  if (reportType === 'comprehensive') {
    const allowed = [
      'farm_profile',
      'cultivation',
      'disease',
      'satellite',
      'market',
      'action_plan',
      'readiness',
    ];
    if (Array.isArray(requestedSections) && requestedSections.length > 0) {
      const filtered = requestedSections.filter((s) => allowed.includes(s));
      if (filtered.length > 0) return filtered;
    }
    return allowed;
  }
  if (reportType === 'disease_diagnosis') return ['disease'];
  if (reportType === 'satellite_observation') return ['satellite'];
  if (reportType === 'market_price') return ['market'];
  if (reportType === 'action_plan') return ['action_plan', 'readiness'];
  return ['farm_profile'];
}

export function buildReportFromRecords(input: {
  reportType: AdvisoryReportType;
  sectionsRequested?: string[];
  farms: any[];
  fields: any[];
  selectedFarm?: any | null;
  selectedField?: any | null;
  assessments: any[];
  observations: any[];
  marketPrices: any[];
  cultivationCycles?: any[];
  farmActivities?: any[];
  weatherCacheCount: number;
}): BuiltAdvisoryReport {
  const generatedAt = new Date().toISOString();
  const includedSections = resolveSectionsForType(input.reportType, input.sectionsRequested);
  const sections: ReportSection[] = [];
  const sourceRecordIds: string[] = [];
  const sourcesMap = new Map<string, { title: string; url: string }>();
  const limitations = new Set<string>();

  // Filter out qa_test disease assessments (preserving legacy unclassified docs)
  const realAssessments = input.assessments.filter((a) => a?.classification !== 'qa_test');
  const qaAssessmentsExcluded = input.assessments.length - realAssessments.length;

  // Exclude satellite observations attached to qa_test fields
  const qaFieldIds = new Set(
    input.fields.filter((f) => f?.verificationStatus === 'qa_test').map((f) => String(f._id))
  );
  const realObservations = input.observations.filter(
    (o) => !(o?.fieldId && qaFieldIds.has(String(o.fieldId)))
  );
  const qaObsExcluded = input.observations.length - realObservations.length;

  if (qaAssessmentsExcluded > 0) {
    limitations.add(
      `${qaAssessmentsExcluded} QA test disease assessment(s) excluded from this genuine farmer report.`
    );
  }
  if (qaObsExcluded > 0) {
    limitations.add(
      `${qaObsExcluded} QA field satellite observation(s) excluded from this agricultural report.`
    );
  }

  for (const sec of includedSections) {
    if (sec === 'farm_profile') {
      const targetFarms = input.selectedFarm ? [input.selectedFarm] : input.farms;
      const targetFields = input.selectedField
        ? [input.selectedField]
        : input.selectedFarm
          ? input.fields.filter((f) => String(f.farmId) === String(input.selectedFarm._id))
          : input.fields;

      if (targetFarms.length === 0) {
        sections.push({
          id: 'farm_profile',
          title: 'Farm & Field Profile',
          available: false,
          statusNote: 'Unavailable — no farms registered',
          summary: 'No farms or fields are registered under this account yet.',
          rows: [],
          bullets: [],
        });
      } else {
        targetFarms.forEach((f) => sourceRecordIds.push(`farm:${String(f._id)}`));
        targetFields.forEach((f) => sourceRecordIds.push(`field:${String(f._id)}`));
        const rows: Array<{ label: string; value: string }> = [];
        for (const f of targetFarms) {
          rows.push({
            label: `Farm: ${f.name}`,
            value: [f.location, f.region].filter(Boolean).join(', ') || 'Location not specified',
          });
        }
        for (const fl of targetFields) {
          const vStatus = fl.verificationStatus || 'unverified';
          rows.push({
            label: `Field: ${fl.name} (${fl.fieldCode})`,
            value: `${fl.areaHectares} ha • ${fl.cropType || 'Crop unset'} • Status: ${vStatus}`,
          });
          if (vStatus === 'unverified' || vStatus === 'qa_test') {
            limitations.add(
              `Field "${fl.name}" has verification status "${vStatus}" — not independently verified.`
            );
          }
        }
        sections.push({
          id: 'farm_profile',
          title: 'Farm & Field Profile',
          available: true,
          statusNote: `${targetFarms.length} farm(s), ${targetFields.length} field(s)`,
          summary: 'Registered farm locations, field areas, crops, and verification statuses.',
          rows,
          bullets: [],
        });
      }
    }

    if (sec === 'cultivation') {
      const cycs = input.cultivationCycles || [];
      const acts = input.farmActivities || [];
      if (cycs.length === 0 && acts.length === 0) {
        sections.push({
          id: 'cultivation',
          title: 'Cultivation History & Farm Activities',
          available: false,
          statusNote: 'Unavailable — no cultivation records entered',
          summary: 'No cultivation cycles or farming activities have been recorded yet.',
          rows: [],
          bullets: [],
        });
      } else {
        cycs.forEach((c) => sourceRecordIds.push(`cycle:${String(c._id)}`));
        acts.forEach((a) => sourceRecordIds.push(`activity:${String(a._id)}`));
        const rows: Array<{ label: string; value: string }> = [];
        for (const c of cycs.slice(0, 10)) {
          rows.push({
            label: `Cycle: ${c.crop}${c.variety ? ` (${c.variety})` : ''} — ${c.status}`,
            value: `Stage: ${c.currentGrowthStage || 'Unrecorded'}${c.sowingDate ? ` • Sown ${new Date(c.sowingDate).toISOString().slice(0, 10)}` : ''}${c.expectedHarvestDate ? ` • Exp. harvest ${new Date(c.expectedHarvestDate).toISOString().slice(0, 10)}` : ''}`,
          });
        }
        for (const a of acts.slice(0, 15)) {
          rows.push({
            label: `${new Date(a.activityDate).toISOString().slice(0, 10)} • ${a.activityType}`,
            value: `${a.status}${a.quantity !== null && a.quantity !== undefined ? ` • ${a.quantity} ${a.unit || ''}` : ''} (farmer entered)`,
          });
        }
        sections.push({
          id: 'cultivation',
          title: 'Cultivation History & Farm Activities',
          available: true,
          statusNote: `${cycs.length} cycle(s), ${acts.length} activity log(s)`,
          summary: 'Farmer-entered cultivation cycles, growth stages, and operational history.',
          rows,
          bullets: [],
        });
      }
    }

    if (sec === 'disease') {
      if (realAssessments.length === 0) {
        sections.push({
          id: 'disease',
          title: 'Crop Disease Assessments',
          available: false,
          statusNote: 'Unavailable — no genuine farmer assessments',
          summary:
            'No genuine farmer disease assessments are recorded yet. QA test uploads are excluded.',
          rows: [],
          bullets: [
            'Upload a clear photograph of an actual rice leaf in Disease Diagnosis to generate real records.',
          ],
        });
      } else {
        realAssessments.forEach((a) => sourceRecordIds.push(`disease:${String(a._id)}`));
        const rows = realAssessments.slice(0, 10).map((a) => ({
          label: `${new Date(a.createdAt || a.inferenceTimestamp).toISOString().slice(0, 10)} (${a.modelVersion})`,
          value:
            a.status === 'ok'
              ? `${String(a.predictedClass).replace(/_/g, ' ')} — ${(Number(a.confidence) * 100).toFixed(1)}% calibrated confidence`
              : `Inconclusive — ${(Number(a.confidence) * 100).toFixed(1)}% top score`,
        }));
        const latest = realAssessments[0];
        if (latest.status === 'ok' && latest.predictedClass) {
          const adv = getDiseaseAdvisory(latest.predictedClass);
          adv.sources.forEach((s) => sourcesMap.set(s.url, { title: s.title, url: s.url }));
        }
        limitations.add(
          'Single-image AI classification is a screening aid only, not an agronomist-confirmed diagnosis or outbreak forecast.'
        );
        sections.push({
          id: 'disease',
          title: 'Crop Disease Assessments',
          available: true,
          statusNote: `${realAssessments.length} genuine assessment(s)`,
          summary: 'Calibrated EfficientNet-B0 classifications (QA test records excluded).',
          rows,
          bullets: [
            'Confirm uncertain or serious symptoms with a qualified agricultural expert before applying treatments.',
          ],
        });
      }
    }

    if (sec === 'satellite') {
      if (realObservations.length === 0) {
        sections.push({
          id: 'satellite',
          title: 'Satellite Observations (Sentinel-2 L2A)',
          available: false,
          statusNote: 'Unavailable — no non-QA observations',
          summary:
            'No Sentinel-2 observations on verified/farmer agricultural fields are available for this report.',
          rows: [],
          bullets: [
            'Confirm a real field boundary before collecting multi-date Sentinel-2 observations.',
          ],
        });
      } else {
        realObservations.forEach((o) => sourceRecordIds.push(`satellite:${String(o._id)}`));
        const rows = realObservations.slice(0, 10).map((o) => ({
          label: `${new Date(o.acquisitionDate).toISOString().slice(0, 10)} • Tile ${o.tileId || 'N/A'}`,
          value: `Mean NDVI ${o.ndvi?.mean ?? 'N/A'} (Med ${o.ndvi?.median ?? 'N/A'}) • Cloud ${o.cloudCoveragePercentage ?? 'N/A'}% • ${o.sampleCount ?? 'N/A'} px`,
        }));
        if (realObservations.length < 2) {
          limitations.add(
            'Only 1 satellite observation is available; no temporal NDVI trend can be computed.'
          );
        }
        sections.push({
          id: 'satellite',
          title: 'Satellite Observations (Sentinel-2 L2A)',
          available: true,
          statusNote: `${realObservations.length} observation(s)`,
          summary: 'Persisted 10m Sentinel-2 Level-2A NDVI statistics (QA polygons excluded).',
          rows,
          bullets: [
            'Source provider: Copernicus Data Space Ecosystem (Statistical API, UTM projection).',
          ],
        });
      }
    }

    if (sec === 'market') {
      if (input.marketPrices.length === 0) {
        sections.push({
          id: 'market',
          title: 'Verified Market Prices',
          available: false,
          statusNote: 'Unavailable — no persisted market records',
          summary: 'No verified persisted mandi price records are available.',
          rows: [],
          bullets: [],
        });
      } else {
        input.marketPrices.forEach((m) => sourceRecordIds.push(`market:${String(m._id)}`));
        sourcesMap.set('https://data.gov.in/', {
          title: 'AGMARKNET / Open Government Data Platform India (data.gov.in)',
          url: 'https://data.gov.in/',
        });
        const rows = input.marketPrices.slice(0, 12).map((m) => ({
          label: `${m.crop}${m.variety ? ` (${m.variety})` : ''} — ${m.market}`,
          value: `Rs. ${m.modalPrice}/${m.unit || 'Quintal'} • ${new Date(m.date).toISOString().slice(0, 10)} (${m.sourceProvider || 'verified'})`,
        }));
        sections.push({
          id: 'market',
          title: 'Verified Market Prices',
          available: true,
          statusNote: `${input.marketPrices.length} verified record(s)`,
          summary:
            'Historical/latest persisted mandi modal prices. No synthetic forecasts included.',
          rows,
          bullets: [],
        });
      }
    }

    if (sec === 'action_plan') {
      const bullets: string[] = [];
      if (realAssessments.length > 0 && realAssessments[0].status === 'ok') {
        const adv = getDiseaseAdvisory(realAssessments[0].predictedClass);
        bullets.push(`Latest scan (${adv.displayName}): ${adv.summary}`);
        adv.safeNextSteps.forEach((s) => bullets.push(s));
        bullets.push(adv.whenToSeekExpert);
        adv.sources.forEach((s) => sourcesMap.set(s.url, { title: s.title, url: s.url }));
      } else {
        bullets.push(
          'Capture and upload a genuine rice leaf photograph to unlock disease-specific TNAU guidance.'
        );
      }
      bullets.push(
        'Do not apply chemical treatments or unverified pesticide dosages without agronomist confirmation.'
      );
      sections.push({
        id: 'action_plan',
        title: 'Evidence-Backed Action Plan',
        available: true,
        statusNote: 'Advisory guidance (dosage-free)',
        summary:
          'Preliminary steps derived strictly from available records and TNAU RAG references.',
        rows: [],
        bullets,
      });
    }

    if (sec === 'readiness') {
      sections.push({
        id: 'readiness',
        title: 'Data Readiness & System Limitations',
        available: true,
        statusNote: 'Transparent audit snapshot',
        summary: 'Current real-world coverage limits affecting automated recommendations.',
        rows: [
          {
            label: 'District Weather Cache (Tamil Nadu)',
            value: `${input.weatherCacheCount}/38 districts cached (yield model training blocked)`,
          },
          {
            label: 'Genuine Farmer Disease Assessments',
            value: `${realAssessments.length}`,
          },
          {
            label: 'Non-QA Satellite Observations',
            value: `${realObservations.length}`,
          },
        ],
        bullets: [
          'Missing weather, IoT telemetry, or unverified field boundaries are reported as unavailable rather than estimated.',
        ],
      });
    }
  }

  const hasUnavailable = sections.some((s) => !s.available);
  limitations.add(
    'AI-generated explanations are preliminary decision-support aids and do not replace agronomist confirmation.'
  );

  return {
    reportType: input.reportType,
    title: REPORT_TITLES[input.reportType],
    generatedAt,
    reportVersion: REPORT_VERSION,
    farmId: input.selectedFarm?._id ? String(input.selectedFarm._id) : null,
    fieldId: input.selectedField?._id ? String(input.selectedField._id) : null,
    farmName: input.selectedFarm?.name || null,
    fieldName: input.selectedField?.name || null,
    status: hasUnavailable ? 'partial' : 'complete',
    includedSections,
    sourceRecordIds,
    provenanceSummary: `${sourceRecordIds.length} source record(s) referenced; QA records excluded.`,
    sections,
    limitations: Array.from(limitations),
    sources: Array.from(sourcesMap.values()),
  };
}

export async function compileAdvisoryReportForUser(params: {
  ownerId: string;
  reportType: AdvisoryReportType;
  farmId?: string;
  fieldId?: string;
  sections?: string[];
  startDate?: string;
  endDate?: string;
}): Promise<BuiltAdvisoryReport> {
  const ownerOid = new mongoose.Types.ObjectId(params.ownerId);
  const readiness = getModelAndDataReadiness();

  const dateFilter: Record<string, any> = {};
  if (params.startDate) dateFilter.$gte = new Date(params.startDate);
  if (params.endDate) dateFilter.$lte = new Date(params.endDate);

  const [
    farms,
    fields,
    assessments,
    observations,
    marketPrices,
    cultivationCycles,
    farmActivities,
  ] = await Promise.all([
    Farm.find({ ownerId: ownerOid }).sort({ createdAt: -1 }).lean(),
    Field.find({ ownerId: ownerOid }).sort({ createdAt: -1 }).lean(),
    DiseaseAssessment.find({
      userId: params.ownerId,
      ...(params.fieldId ? { fieldId: params.fieldId } : {}),
      ...(Object.keys(dateFilter).length ? { createdAt: dateFilter } : {}),
    })
      .sort({ createdAt: -1 })
      .limit(25)
      .lean(),
    SatelliteObservation.find({
      ownerId: ownerOid,
      ...(params.fieldId && mongoose.isValidObjectId(params.fieldId)
        ? { fieldId: new mongoose.Types.ObjectId(params.fieldId) }
        : {}),
      ...(Object.keys(dateFilter).length ? { acquisitionDate: dateFilter } : {}),
    })
      .sort({ acquisitionDate: -1 })
      .limit(25)
      .lean(),
    MarketPrice.find({}).sort({ date: -1 }).limit(15).lean(),
    CultivationCycle.find({
      ownerId: ownerOid,
      ...(params.fieldId && mongoose.isValidObjectId(params.fieldId)
        ? { fieldId: new mongoose.Types.ObjectId(params.fieldId) }
        : {}),
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
    FarmActivity.find({
      ownerId: ownerOid,
      ...(params.fieldId && mongoose.isValidObjectId(params.fieldId)
        ? { fieldId: new mongoose.Types.ObjectId(params.fieldId) }
        : {}),
    })
      .sort({ activityDate: -1 })
      .limit(30)
      .lean(),
  ]);

  const selectedFarm = params.farmId
    ? farms.find((f: any) => String(f._id) === params.farmId) || null
    : null;
  const selectedField = params.fieldId
    ? fields.find((f: any) => String(f._id) === params.fieldId) || null
    : null;

  return buildReportFromRecords({
    reportType: params.reportType,
    sectionsRequested: params.sections,
    farms,
    fields,
    selectedFarm,
    selectedField,
    assessments,
    observations,
    marketPrices,
    cultivationCycles,
    farmActivities,
    weatherCacheCount: readiness.weatherCacheCount,
  });
}

export async function generateReportPdfBuffer(report: BuiltAdvisoryReport): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      bufferPages: true,
      info: {
        Title: `AgriFlux — ${report.title}`,
        Author: 'AgriFlux Agricultural Intelligence Platform',
        Subject: 'Farmer Advisory Report (Evidence-Backed)',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header Banner
    doc.rect(0, 0, doc.page.width, 82).fill('#15803d');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(18).text('AGRIFLUX', 48, 22);
    doc.font('Helvetica').fontSize(10).text(report.title, 48, 46);
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(
        `STATUS: ${report.status.toUpperCase()}  |  ${report.reportVersion}`,
        doc.page.width - 240,
        32,
        { width: 192, align: 'right' }
      );

    doc.y = 100;
    doc.fillColor('#374151').font('Helvetica').fontSize(9);
    doc.text(`Generated: ${new Date(report.generatedAt).toUTCString()}`);
    if (report.farmName) doc.text(`Farm: ${report.farmName}`);
    if (report.fieldName) doc.text(`Field: ${report.fieldName}`);
    doc.text(`Provenance: ${report.provenanceSummary}`);
    doc.moveDown(1);

    // Sections
    for (const sec of report.sections) {
      if (doc.y > doc.page.height - 130) doc.addPage();
      doc.fillColor('#15803d').font('Helvetica-Bold').fontSize(12).text(sec.title);
      doc.fillColor('#6b7280').font('Helvetica-Oblique').fontSize(8.5).text(`${sec.statusNote}`);
      doc.moveDown(0.25);
      doc.fillColor('#111827').font('Helvetica').fontSize(9.5).text(sec.summary);
      doc.moveDown(0.35);

      for (const row of sec.rows) {
        if (doc.y > doc.page.height - 80) doc.addPage();
        doc
          .fillColor('#1f2937')
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text(row.label, { continued: true });
        doc.fillColor('#374151').font('Helvetica').fontSize(8.5).text(`:  ${row.value}`);
      }

      if (sec.bullets.length > 0) {
        doc.moveDown(0.25);
        for (const b of sec.bullets) {
          if (doc.y > doc.page.height - 80) doc.addPage();
          doc.fillColor('#374151').font('Helvetica').fontSize(8.5).text(`•  ${b}`);
        }
      }

      doc.moveDown(0.9);
      doc
        .strokeColor('#e5e7eb')
        .lineWidth(0.5)
        .moveTo(48, doc.y)
        .lineTo(doc.page.width - 48, doc.y)
        .stroke();
      doc.moveDown(0.6);
    }

    // Sources
    if (report.sources.length > 0) {
      if (doc.y > doc.page.height - 100) doc.addPage();
      doc.fillColor('#15803d').font('Helvetica-Bold').fontSize(10).text('Sources & Citations');
      doc.moveDown(0.2);
      for (const s of report.sources) {
        doc.fillColor('#374151').font('Helvetica').fontSize(8).text(`• ${s.title} (${s.url})`);
      }
      doc.moveDown(0.6);
    }

    // Limitations & Disclaimer
    if (report.limitations.length > 0) {
      if (doc.y > doc.page.height - 100) doc.addPage();
      doc
        .fillColor('#92400e')
        .font('Helvetica-Bold')
        .fontSize(10)
        .text('Limitations & Disclaimers');
      doc.moveDown(0.2);
      for (const lim of report.limitations) {
        doc.fillColor('#78350f').font('Helvetica').fontSize(8).text(`• ${lim}`);
      }
    }

    // Page numbers footer
    const pageRange = doc.bufferedPageRange();
    for (let i = 0; i < pageRange.count; i++) {
      doc.switchToPage(i);
      doc
        .fillColor('#9ca3af')
        .font('Helvetica')
        .fontSize(8)
        .text(
          `AgriFlux Advisory Report  •  Page ${i + 1} of ${pageRange.count}`,
          48,
          doc.page.height - 32,
          { width: doc.page.width - 96, align: 'center' }
        );
    }

    doc.end();
  });
}
