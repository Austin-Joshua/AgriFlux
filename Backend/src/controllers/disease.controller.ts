import { Request, Response } from 'express';
import axios from 'axios';
import mongoose from 'mongoose';
import DiseaseAssessment from '../../../Database/Models/DiseaseAssessment';
import { isDBConnected } from '../config/db';
import { isRealAdmin } from '../middleware/auth';
import { env } from '../config/env';
import { canUserAccessField } from '../services/iot-domain.service';
import {
  classifyDiagnosisResultState,
  DIAGNOSIS_DISCLAIMER,
  getDiseaseAdvisory,
} from '../services/disease-advisory.service';
import { safeErr } from '../utils/errors';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const getMlConfig = () => ({
  url: (process.env.ML_SERVICE_URL || env.ML_SERVICE_URL || 'http://127.0.0.1:8001').replace(
    /\/$/,
    ''
  ),
  apiKey: process.env.ML_INTERNAL_API_KEY || env.ML_INTERNAL_API_KEY || '',
  timeoutMs: Math.max(
    3000,
    parseInt(process.env.ML_SERVICE_TIMEOUT_MS || String(env.ML_SERVICE_TIMEOUT_MS || 55000), 10) ||
      55000
  ),
});

/**
 * Verifies real image file signatures (JPEG, PNG, WebP) instead of trusting client mimeType alone.
 */
export const hasValidImageMagicBytes = (buffer: Buffer, mimeType: string): boolean => {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
};

/**
 * GET /api/disease/status
 * Reports truthful ML service & model artifact availability without exposing internal keys.
 * Probes /health first (fast liveness), and when checkpointExists is true but modelLoaded
 * is still false (e.g. cold ONNX container before first inference), probes /ready once.
 */
export const getDiseaseServiceStatus = async (_req: Request, res: Response) => {
  const { url } = getMlConfig();
  try {
    const resp = await axios.get(`${url}/health`, { timeout: 3000 });
    let data = resp.data || {};
    if (data.modelLoaded === false && data.checkpointExists === true) {
      try {
        const readyResp = await axios.get(`${url}/ready`, { timeout: 10000 });
        if (readyResp.data?.ready === true && readyResp.data?.integrityVerified === true) {
          data = {
            ...data,
            status: 'ok',
            modelLoaded: true,
            ready: true,
            integrityVerified: true,
            modelVersion: readyResp.data.modelVersion || data.modelVersion,
          };
        }
      } catch {
        // Keep truthful modelLoaded: false status from /health when /ready returns 503
      }
    }
    return res.status(200).json({ success: true, serviceReachable: true, ...data });
  } catch {
    return res.status(200).json({
      success: true,
      serviceReachable: false,
      modelLoaded: false,
      status: 'ml_service_offline',
      message: 'Crop disease analysis service is currently offline. Please try again later.',
    });
  }
};

/**
 * POST /api/disease/predict
 * Authenticated proxy accepting base64 image payload, verifying optional fieldId ownership,
 * forwarding multipart bytes to FastAPI with AbortController timeout cleanup, validating
 * response shape, and explicitly reporting MongoDB persistence status.
 */
export const predictDisease = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!user?.id) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const { imageBase64, mimeType, filename, fieldId, qaTestMode, qaReason } = req.body || {};
    if (qaTestMode === true && env.NODE_ENV === 'production') {
      return res.status(403).json({
        success: false,
        message: 'QA test assessment mode is disabled in production environments.',
      });
    }
    const isQaSubmission = qaTestMode === true && env.NODE_ENV !== 'production';
    if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
      return res.status(400).json({ success: false, message: 'imageBase64 is required.' });
    }

    const cleanMime = String(mimeType || '').toLowerCase();
    if (!ALLOWED_MIMES.has(cleanMime)) {
      return res.status(415).json({
        success: false,
        message: 'Unsupported image format. Allowed: image/jpeg, image/png, image/webp.',
      });
    }

    // Verify optional fieldId ownership BEFORE running inference or persisting
    let validatedFieldId: string | undefined;
    if (fieldId !== undefined && fieldId !== null && String(fieldId).trim() !== '') {
      const candidateFieldId = String(fieldId).trim();
      const allowed = await canUserAccessField(
        {
          id: String(user.id),
          email: user.email,
          role: user.role,
          isDemo: Boolean(user.isDemo),
        },
        candidateFieldId
      );
      if (!allowed) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: you do not have access to the specified field.',
        });
      }
      validatedFieldId = candidateFieldId;
    }

    const stripped = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    const buffer = Buffer.from(stripped, 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid base64 image payload.' });
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      return res.status(413).json({
        success: false,
        message: 'Image exceeds maximum size limit (10 MB).',
      });
    }
    if (!hasValidImageMagicBytes(buffer, cleanMime)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid image file signature. Upload a genuine JPEG, PNG, or WebP image.',
      });
    }

    const { url, apiKey, timeoutMs } = getMlConfig();
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([buffer], { type: cleanMime }),
      String(filename || 'leaf.jpg').replace(/[^\w.-]/g, '_')
    );

    const headers: Record<string, string> = {};
    if (apiKey) headers['x-ml-api-key'] = apiKey;

    let mlRes: globalThis.Response;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      mlRes = await fetch(`${url}/predict/disease`, {
        method: 'POST',
        headers,
        body: formData,
        signal: controller.signal,
      });
    } catch (err: any) {
      const isTimeout = err?.name === 'AbortError';
      return res.status(isTimeout ? 504 : 503).json({
        success: false,
        status: isTimeout ? 'ml_service_timeout' : 'ml_service_offline',
        message: isTimeout
          ? 'Disease analysis timed out before a response was received. Please try again.'
          : 'Disease analysis service is temporarily unavailable. No diagnosis was generated.',
      });
    } finally {
      clearTimeout(timer);
    }

    const payload: any = await mlRes.json().catch(() => ({}));
    if (!mlRes.ok) {
      return res.status(mlRes.status === 503 ? 503 : mlRes.status).json({
        success: false,
        status: mlRes.status === 503 ? 'model_missing' : 'inference_error',
        message: payload?.detail || 'Disease analysis service rejected the uploaded image.',
      });
    }

    // Validate response shape before trusting/persisting
    if (
      !payload ||
      (payload.status !== 'ok' && payload.status !== 'inconclusive') ||
      typeof payload.confidence !== 'number'
    ) {
      return res.status(502).json({
        success: false,
        message: 'Malformed response received from disease analysis service.',
      });
    }

    let persisted = false;
    let assessmentId: string | null = null;
    let persistenceWarning: string | undefined;

    if (isDBConnected || mongoose.connection.readyState === 1) {
      try {
        const doc = await DiseaseAssessment.create({
          userId: String(user.id),
          fieldId: validatedFieldId,
          status: payload.status,
          predictedClass: payload.predictedClass ?? null,
          confidence: payload.confidence,
          alternatives: Array.isArray(payload.alternatives) ? payload.alternatives : [],
          modelVersion: String(payload.modelVersion || 'unknown'),
          supportedClasses: Array.isArray(payload.supportedClasses) ? payload.supportedClasses : [],
          imageMimeType: cleanMime,
          imageSizeBytes: buffer.length,
          inferenceTimestamp: new Date(payload.inferenceTimestamp || Date.now()),
          limitations: Array.isArray(payload.limitations) ? payload.limitations : [],
          classification: isQaSubmission ? 'qa_test' : 'farmer_assessment',
          classificationReason: isQaSubmission
            ? String(qaReason || 'Explicit local QA test submission.').slice(0, 400)
            : null,
          classifiedAt: isQaSubmission ? new Date() : null,
        });
        persisted = true;
        assessmentId = String(doc._id);
      } catch (persistErr: any) {
        persisted = false;
        persistenceWarning =
          'Analysis succeeded, but saving this assessment to your history failed. Please retry if you need it saved.';
        console.error(
          `[disease] Failed to persist assessment for user ${String(user.id)}: ${persistErr?.message || 'unknown'}`
        );
      }
    } else {
      persistenceWarning =
        'Database is currently unavailable; this assessment was not saved to history.';
    }

    const resultState = classifyDiagnosisResultState(payload.status, payload.confidence);
    const advisory =
      payload.status === 'ok' && payload.predictedClass
        ? getDiseaseAdvisory(payload.predictedClass)
        : null;

    return res.status(200).json({
      success: true,
      ...payload,
      resultState,
      disclaimer: DIAGNOSIS_DISCLAIMER,
      advisory,
      persisted,
      assessmentId,
      ...(persistenceWarning ? { persistenceWarning } : {}),
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: safeErr(err, 'Internal error running disease inference proxy.', 'disease'),
    });
  }
};

export const getDiseaseAdvisoryByClass = async (req: Request, res: Response) => {
  const user = (req as any).user;
  if (!user?.id) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }
  const diseaseClass = String(req.params.diseaseClass || '');
  const advisory = getDiseaseAdvisory(diseaseClass);
  return res.status(200).json({ success: true, data: advisory });
};

/**
 * GET /api/disease/history
 * Returns owner-scoped disease assessments (never leaks another farmer's uploads/results).
 */
export const getDiseaseHistory = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!user?.id) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (!isDBConnected && mongoose.connection.readyState !== 1) {
      return res.status(200).json({ success: true, source: 'unavailable', count: 0, data: [] });
    }
    const filter: Record<string, any> = isRealAdmin(user) ? {} : { userId: String(user.id) };
    const scope = String(req.query?.classification || 'all').toLowerCase();
    if (scope === 'real' || scope === 'farmer_assessment') {
      filter.classification = { $ne: 'qa_test' };
    } else if (scope === 'qa' || scope === 'qa_test') {
      filter.classification = 'qa_test';
    }
    const rows = await DiseaseAssessment.find(filter).sort({ createdAt: -1 }).limit(25).lean();
    const qaCount = rows.filter((r: any) => r.classification === 'qa_test').length;
    const realCount = rows.length - qaCount;
    return res.status(200).json({
      success: true,
      source: 'database',
      count: rows.length,
      realCount,
      qaCount,
      data: rows,
    });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'disease') });
  }
};
