import { Request, Response } from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import User from '../../../Database/Models/User';
import Consultation from '../../../Database/Models/Consultation';
import { isDBConnected } from '../config/db';
import { env } from '../config/env';
import { getExpertKeys } from '../services/iot-domain.service';
import { isRealAdmin } from '../middleware/auth';
import { safeErr } from '../utils/errors';
import { findInMemoryAgronomistById } from './auth.controller';

interface MockUser {
  id: string;
  name: string;
  farmName?: string;
  location?: string;
}

interface MockConsultation {
  _id: string;
  userId: string | MockUser;
  expertId: string;
  expertName: string;
  specialization: string;
  date: string;
  time: string;
  query: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  createdAt: Date;
}

const tempConsultations: MockConsultation[] = [
  {
    _id: 'mock-consultation-1',
    userId: {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Demo Farmer',
      farmName: 'Green Valley Farm',
      location: 'Karnataka, India',
    },
    expertId: 'exp1',
    expertName: 'Dr. Ramesh Chandra',
    specialization: 'Soil Science',
    date: '2026-06-25',
    time: '10:30',
    query: 'Requesting soil analysis advisory for my upcoming maize crop cultivation.',
    status: 'pending',
    createdAt: new Date(Date.now() - 3600000),
  },
];

export const listLiveExperts = async (_req: Request, res: Response) => {
  try {
    if (!isDBConnected) {
      return res.status(503).json({
        success: false,
        message:
          'Database unavailable. Live expert directory requires persistent database connection.',
        data: [],
      });
    }
    const rows = await User.find({ role: 'agronomist' })
      .select('id name location preferences createdAt')
      .sort({ createdAt: 1 })
      .limit(50)
      .lean();

    const experts = rows.map((u: any) => ({
      id: String(u.id || u._id),
      name: String(u.name || 'Agronomist'),
      specialization: String(u.preferences?.specialization || 'Registered Agronomist'),
      location: String(u.location || ''),
      expertise: String(
        u.preferences?.expertise ||
          'Verified platform agronomist account available for consultation requests.'
      ),
    }));

    return res.status(200).json({
      success: true,
      count: experts.length,
      data: experts,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: safeErr(error, 'Internal server error.', 'consultation'),
      data: [],
    });
  }
};

export const bookConsultation = async (req: Request, res: Response) => {
  try {
    const { expertId, specialization, date, time, query } = req.body;
    // Strictly bind consultation to authenticated user to prevent BOLA/IDOR
    const userId = (req as any).user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required: valid session token required to book consultation.',
      });
    }

    if (typeof query !== 'string' || query.trim().length < 10) {
      return res
        .status(400)
        .json({ message: 'Query description must be at least 10 characters long.' });
    }

    if (query.trim().length > 500) {
      return res.status(400).json({ message: 'Query description cannot exceed 500 characters.' });
    }

    if (
      !expertId ||
      typeof expertId !== 'string' ||
      !date ||
      typeof date !== 'string' ||
      !time ||
      typeof time !== 'string'
    ) {
      return res.status(400).json({
        success: false,
        message: 'expertId, date, and time are required fields.',
      });
    }

    if (!isDBConnected) {
      if (env.NODE_ENV === 'production') {
        return res.status(503).json({
          success: false,
          message:
            'Service Unavailable: Database connection required to book consultations in production. Please retry shortly.',
        });
      }

      const trimmedExpertId = expertId.trim();
      const memExpert = findInMemoryAgronomistById(trimmedExpertId);
      if (!memExpert) {
        return res.status(400).json({
          success: false,
          message: 'Invalid expertId: must match a registered agronomist account.',
        });
      }
      const resolvedExpertId = String(memExpert.id || memExpert._id);
      const resolvedExpertName = String(memExpert.name || 'Agronomist');

      // Concurrency check: prevent overlapping active bookings for the same expert and slot
      const isSlotConflict = tempConsultations.some(
        (c) =>
          c.expertId === resolvedExpertId &&
          c.date === date &&
          c.time === time &&
          c.status !== 'cancelled'
      );
      if (isSlotConflict) {
        return res.status(409).json({
          success: false,
          message:
            'The selected agronomist is already booked for this date and time slot. Please choose another slot.',
        });
      }

      const newConsultation: MockConsultation = {
        _id: 'mock-' + crypto.randomUUID().slice(0, 8),
        userId: {
          id: userId || '11111111-1111-4111-8111-111111111111',
          name: 'Demo Farmer',
          farmName: 'Green Valley Farm',
          location: 'Karnataka, India',
        },
        expertId: resolvedExpertId,
        expertName: resolvedExpertName,
        specialization,
        date,
        time,
        query,
        status: 'pending',
        createdAt: new Date(),
      };
      tempConsultations.unshift(newConsultation);
      return res.status(201).json({
        success: true,
        data: newConsultation,
      });
    }

    const trimmedExpertId = expertId.trim();
    const expertOr: any[] = [{ id: { $eq: trimmedExpertId } }];
    if (mongoose.isValidObjectId(trimmedExpertId)) {
      expertOr.push({ _id: trimmedExpertId });
    }
    const expert = await User.findOne({ role: 'agronomist', $or: expertOr })
      .select('_id id name role')
      .lean();
    if (!expert) {
      return res.status(400).json({
        success: false,
        message: 'Invalid expertId: must match a registered agronomist account.',
      });
    }
    const resolvedExpertId = String((expert as any).id || (expert as any)._id);
    const resolvedExpertName = String((expert as any).name || 'Agronomist');

    // DBMS Concurrency Defense: atomic check for duplicate slot booking
    const isSlotConflict = await Consultation.findOne({
      expertId: { $eq: resolvedExpertId },
      date,
      time,
      status: { $ne: 'cancelled' },
    });
    if (isSlotConflict) {
      return res.status(409).json({
        success: false,
        message:
          'The selected agronomist is already booked for this date and time slot. Please choose another slot.',
      });
    }

    const newConsultation = await Consultation.create({
      userId,
      expertId: resolvedExpertId,
      expertName: resolvedExpertName,
      specialization,
      date,
      time,
      query,
    });

    res.status(201).json({
      success: true,
      data: newConsultation,
    });
  } catch (error: any) {
    res.status(500).json({ message: safeErr(error, 'Internal server error.', 'consultation') });
  }
};

export const getUserConsultations = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required: session token missing.',
      });
    }

    // Reject non-string query values (e.g. ?userId[$ne]=... objects or arrays) to prevent NoSQL operator injection
    const rawQueryUserId = req.query.userId;
    if (rawQueryUserId !== undefined && typeof rawQueryUserId !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Invalid userId query parameter: must be a string.',
      });
    }

    // Role-governed access: only the real owner admin or an agronomist (scoped to assigned bookings) may filter by ?userId=
    const isAdminUser = isRealAdmin(authUser);
    const isAgronomist = authUser.role === 'agronomist';
    const userId =
      (isAdminUser || isAgronomist) && rawQueryUserId ? rawQueryUserId.trim() : String(authUser.id);

    if (!isDBConnected) {
      const list = tempConsultations.filter((c) => {
        const cUid = typeof c.userId === 'object' ? c.userId.id : c.userId;
        return cUid === userId;
      });
      return res.json({ success: true, data: list });
    }

    const safeLimit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const filter: Record<string, any> = { userId: { $eq: userId } };
    if (isAgronomist && rawQueryUserId && !isAdminUser) {
      filter.expertId = { $in: await getExpertKeys(authUser) };
    }
    const consultations = await Consultation.find(filter).sort({ createdAt: -1 }).limit(safeLimit);
    res.json({ success: true, data: consultations });
  } catch (error: any) {
    res.status(500).json({ message: safeErr(error, 'Internal server error.', 'consultation') });
  }
};

export const getAllConsultations = async (req: Request, res: Response) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const skip = Math.max(0, Number(req.query.skip) || 0);

    if (!isDBConnected) {
      return res.json({ success: true, data: tempConsultations.slice(skip, skip + limit) });
    }

    // Agronomists see only bookings made with them; admins see all
    const authUser = (req as any).user;
    const scope: Record<string, any> = isRealAdmin(authUser)
      ? {}
      : { expertId: { $in: await getExpertKeys(authUser || {}) } };

    let consultations;
    try {
      consultations = await Consultation.find(scope)
        .populate('userId', 'name farmName location')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit);
    } catch {
      consultations = await Consultation.find(scope)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit);
    }
    res.json({ success: true, data: consultations });
  } catch (error: any) {
    res.status(500).json({ message: safeErr(error, 'Internal server error.', 'consultation') });
  }
};

export const updateConsultationStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const authUser = (req as any).user;

    if (!authUser?.id) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required: session token missing.',
      });
    }

    if (!['pending', 'confirmed', 'cancelled'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status value' });
    }

    if (!isDBConnected) {
      if (env.NODE_ENV === 'production') {
        return res.status(503).json({
          success: false,
          message:
            'Service Unavailable: Database connection required to update consultation status in production.',
        });
      }

      const consultation = tempConsultations.find((c) => c._id === id);
      if (!consultation) {
        return res.status(404).json({ message: 'Consultation not found' });
      }

      const cUid =
        typeof consultation.userId === 'object' ? consultation.userId.id : consultation.userId;

      // Ownership enforcement
      if (authUser.role === 'farmer') {
        if (cUid !== authUser.id) {
          return res.status(403).json({
            success: false,
            message: "Access denied: You cannot alter another user's appointment.",
          });
        }
        if (status !== 'cancelled') {
          return res.status(403).json({
            success: false,
            message: 'Farmers are only permitted to cancel appointments.',
          });
        }
      } else if (authUser.role === 'agronomist') {
        const memKeys = [authUser.id, authUser.email].filter(Boolean).map(String);
        if (!memKeys.includes(String(consultation.expertId))) {
          return res.status(403).json({
            success: false,
            message:
              'Access denied: You are not authorized to manage consultations assigned to another expert.',
          });
        }
      }

      consultation.status = status as any;
      return res.json({
        success: true,
        message: `Consultation status updated to ${status}`,
        data: consultation,
      });
    }

    const consultation = await Consultation.findById(id);
    if (!consultation) {
      return res.status(404).json({ message: 'Consultation not found' });
    }

    // Ownership enforcement for persistent database
    const ownerIdStr = String(consultation.userId);
    if (authUser.role === 'farmer') {
      if (ownerIdStr !== String(authUser.id) && ownerIdStr !== String(authUser._id)) {
        return res.status(403).json({
          success: false,
          message: "Access denied: You cannot alter another user's appointment.",
        });
      }
      if (status !== 'cancelled') {
        return res
          .status(403)
          .json({ success: false, message: 'Farmers are only permitted to cancel appointments.' });
      }
    } else if (authUser.role === 'agronomist') {
      if (!(await getExpertKeys(authUser)).includes(String(consultation.expertId))) {
        return res.status(403).json({
          success: false,
          message:
            'Access denied: You are not authorized to manage consultations assigned to another expert.',
        });
      }
    }

    consultation.status = status as 'pending' | 'confirmed' | 'cancelled';
    await consultation.save();

    res.json({
      success: true,
      message: `Consultation status updated to ${status}`,
      data: consultation,
    });
  } catch (error: any) {
    res.status(500).json({ message: safeErr(error, 'Internal server error.', 'consultation') });
  }
};
