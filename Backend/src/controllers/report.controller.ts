import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Report, { AdvisoryReportType } from '../../../Database/Models/Report';
import { isDBConnected } from '../config/db';
import { isRealAdmin } from '../middleware/auth';
import { safeErr } from '../utils/errors';
import { canUserAccessField } from '../services/iot-domain.service';
import {
  BuiltAdvisoryReport,
  compileAdvisoryReportForUser,
  generateReportPdfBuffer,
} from '../services/advisory-report.service';

const ALLOWED_TYPES: Set<AdvisoryReportType> = new Set([
  'farm_profile',
  'disease_diagnosis',
  'satellite_observation',
  'market_price',
  'action_plan',
  'comprehensive',
]);

const ensureDB = (res: Response): boolean => {
  if (!isDBConnected && mongoose.connection.readyState !== 1) {
    res.status(503).json({
      success: false,
      message: 'Persistent database unavailable. Advisory reports require MongoDB.',
    });
    return false;
  }
  return true;
};

const validateReportInput = async (user: any, body: any) => {
  const reportType = String(body?.reportType || 'comprehensive') as AdvisoryReportType;
  if (!ALLOWED_TYPES.has(reportType)) {
    return { errorStatus: 400, error: `Unsupported reportType: "${reportType}".` };
  }
  const fieldId =
    body?.fieldId && String(body.fieldId).trim() ? String(body.fieldId).trim() : undefined;
  if (fieldId) {
    const allowed = await canUserAccessField(
      {
        id: String(user.id),
        email: user.email,
        role: user.role,
        isDemo: Boolean(user.isDemo),
      },
      fieldId
    );
    if (!allowed) {
      return { errorStatus: 403, error: 'Forbidden: you do not have access to this field.' };
    }
  }
  const farmId =
    body?.farmId && String(body.farmId).trim() ? String(body.farmId).trim() : undefined;
  const sections = Array.isArray(body?.sections) ? body.sections.map(String) : undefined;
  const startDate = typeof body?.startDate === 'string' ? body.startDate : undefined;
  const endDate = typeof body?.endDate === 'string' ? body.endDate : undefined;
  return { reportType, farmId, fieldId, sections, startDate, endDate };
};

export const previewReport = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const parsed = await validateReportInput(user, req.body);
    if ('error' in parsed) {
      return res.status(parsed.errorStatus!).json({ success: false, message: parsed.error });
    }
    const report = await compileAdvisoryReportForUser({
      ownerId: String(user.id),
      reportType: parsed.reportType,
      farmId: parsed.farmId,
      fieldId: parsed.fieldId,
      sections: parsed.sections,
      startDate: parsed.startDate,
      endDate: parsed.endDate,
    });
    return res.status(200).json({ success: true, data: report });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'report') });
  }
};

export const generateAndSaveReport = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const parsed = await validateReportInput(user, req.body);
    if ('error' in parsed) {
      return res.status(parsed.errorStatus!).json({ success: false, message: parsed.error });
    }
    const built = await compileAdvisoryReportForUser({
      ownerId: String(user.id),
      reportType: parsed.reportType,
      farmId: parsed.farmId,
      fieldId: parsed.fieldId,
      sections: parsed.sections,
      startDate: parsed.startDate,
      endDate: parsed.endDate,
    });

    const doc = await Report.create({
      userId: new mongoose.Types.ObjectId(String(user.id)),
      type: built.reportType,
      title: built.title,
      farmId:
        built.farmId && mongoose.isValidObjectId(built.farmId)
          ? new mongoose.Types.ObjectId(built.farmId)
          : null,
      fieldId:
        built.fieldId && mongoose.isValidObjectId(built.fieldId)
          ? new mongoose.Types.ObjectId(built.fieldId)
          : null,
      reportVersion: built.reportVersion,
      includedSections: built.includedSections,
      sourceRecordIds: built.sourceRecordIds,
      provenanceSummary: built.provenanceSummary,
      status: built.status,
      content: {
        metrics: {
          farmName: built.farmName,
          fieldName: built.fieldName,
        },
        analysis: built.provenanceSummary,
        sections: built.sections,
        limitations: built.limitations,
        sources: built.sources,
      },
    });

    return res.status(201).json({
      success: true,
      reportId: String(doc._id),
      data: built,
    });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'report') });
  }
};

export const listReportHistory = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const ownerOid = new mongoose.Types.ObjectId(String(user.id));
    const rows = await Report.find({ userId: ownerOid }).sort({ createdAt: -1 }).limit(30).lean();
    return res.status(200).json({ success: true, count: rows.length, data: rows });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'report') });
  }
};

export const getReportById = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const reportId = String(req.params.reportId);
    if (!mongoose.isValidObjectId(reportId)) {
      return res.status(400).json({ success: false, message: 'Invalid reportId.' });
    }
    const row: any = await Report.findById(reportId).lean();
    if (!row) return res.status(404).json({ success: false, message: 'Report not found.' });
    if (String(row.userId) !== String(user.id) && !isRealAdmin(user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: report access denied.' });
    }
    return res.status(200).json({ success: true, data: row });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'report') });
  }
};

export const downloadReportPdf = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const reportId = String(req.params.reportId);
    if (!mongoose.isValidObjectId(reportId)) {
      return res.status(400).json({ success: false, message: 'Invalid reportId.' });
    }
    const row: any = await Report.findById(reportId).lean();
    if (!row) return res.status(404).json({ success: false, message: 'Report not found.' });
    if (String(row.userId) !== String(user.id) && !isRealAdmin(user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: report access denied.' });
    }

    const report: BuiltAdvisoryReport = {
      reportType: row.type,
      title: row.title,
      generatedAt: new Date(row.createdAt).toISOString(),
      reportVersion: row.reportVersion || 'agriflux-report-v1',
      farmId: row.farmId ? String(row.farmId) : null,
      fieldId: row.fieldId ? String(row.fieldId) : null,
      farmName: row.content?.metrics?.farmName || null,
      fieldName: row.content?.metrics?.fieldName || null,
      status: row.status || 'partial',
      includedSections: row.includedSections || [],
      sourceRecordIds: row.sourceRecordIds || [],
      provenanceSummary: row.provenanceSummary || row.content?.analysis || '',
      sections: Array.isArray(row.content?.sections) ? row.content.sections : [],
      limitations: Array.isArray(row.content?.limitations) ? row.content.limitations : [],
      sources: Array.isArray(row.content?.sources) ? row.content.sources : [],
    };

    const buffer = await generateReportPdfBuffer(report);
    const filename = `agriflux-${row.type}-${String(row._id).slice(-6)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    return res.status(200).send(buffer);
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'report') });
  }
};
