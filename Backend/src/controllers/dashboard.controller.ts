import { Request, Response } from 'express';
import mongoose from 'mongoose';
import SmartAlert from '../../../Database/Models/SmartAlert';
import { isDBConnected } from '../config/db';
import { isRealAdmin } from '../middleware/auth';
import {
  getOwnerDashboardOverview,
  syncOwnerSmartAlerts,
} from '../services/dashboard-alerts.service';
import { safeErr } from '../utils/errors';

const ensureDB = (res: Response): boolean => {
  if (!isDBConnected && mongoose.connection.readyState !== 1) {
    res.status(503).json({
      success: false,
      message: 'Persistent database unavailable. Dashboard & alerts require MongoDB.',
    });
    return false;
  }
  return true;
};

export const getDashboardOverview = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const fieldId = typeof req.query.fieldId === 'string' ? req.query.fieldId : undefined;
    const data = await getOwnerDashboardOverview(String(user.id), fieldId);
    return res.status(200).json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to load dashboard overview.',
      error: safeErr(err, 'Internal server error.', 'dashboard'),
    });
  }
};

export const listAlerts = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const ownerOid = new mongoose.Types.ObjectId(String(user.id));

    const includeDismissed = req.query.includeDismissed === 'true';
    const filter: Record<string, any> = { ownerId: ownerOid };
    if (!includeDismissed) filter.dismissed = false;

    const [alerts, unreadCount] = await Promise.all([
      SmartAlert.find(filter).sort({ createdAt: -1 }).limit(50).lean(),
      SmartAlert.countDocuments({ ownerId: ownerOid, dismissed: false, read: false }),
    ]);

    return res.status(200).json({
      success: true,
      unreadCount,
      count: alerts.length,
      data: alerts,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve alerts.',
      error: safeErr(err, 'Internal server error.', 'dashboard'),
    });
  }
};

export const syncAlerts = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    // Strictly derive ownerId from verified JWT context (never trust req.body.ownerId)
    const user = (req as any).user;
    if (!user?.id) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    const summary = await syncOwnerSmartAlerts(String(user.id));
    return res.status(200).json({
      success: true,
      ...summary,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to synchronize alerts.',
      error: safeErr(err, 'Internal server error.', 'dashboard'),
    });
  }
};

export const markAlertRead = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const alertId = String(req.params.alertId);
    if (!mongoose.isValidObjectId(alertId)) {
      return res.status(400).json({ success: false, message: 'Invalid alertId.' });
    }
    const alert = await SmartAlert.findById(alertId);
    if (!alert) return res.status(404).json({ success: false, message: 'Alert not found.' });
    if (String(alert.ownerId) !== String(user.id) && !isRealAdmin(user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: alert access denied.' });
    }
    alert.read = true;
    alert.readAt = new Date();
    await alert.save();
    return res.status(200).json({ success: true, data: alert });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'dashboard') });
  }
};

export const markAllAlertsRead = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const ownerOid = new mongoose.Types.ObjectId(String(user.id));
    const result = await SmartAlert.updateMany(
      { ownerId: ownerOid, dismissed: false, read: false },
      { $set: { read: true, readAt: new Date() } }
    );
    return res.status(200).json({
      success: true,
      updatedCount: result.modifiedCount,
    });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'dashboard') });
  }
};

export const dismissAlert = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const alertId = String(req.params.alertId);
    if (!mongoose.isValidObjectId(alertId)) {
      return res.status(400).json({ success: false, message: 'Invalid alertId.' });
    }
    const alert = await SmartAlert.findById(alertId);
    if (!alert) return res.status(404).json({ success: false, message: 'Alert not found.' });
    if (String(alert.ownerId) !== String(user.id) && !isRealAdmin(user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: alert access denied.' });
    }
    alert.dismissed = true;
    alert.dismissedAt = new Date();
    alert.read = true;
    alert.readAt = alert.readAt || new Date();
    await alert.save();
    return res.status(200).json({ success: true, data: alert });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'dashboard') });
  }
};
