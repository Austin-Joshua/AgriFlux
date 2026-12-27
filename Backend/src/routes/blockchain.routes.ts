import { Router, Request, Response } from 'express';
import { blockchain, BlockType } from '../services/blockchain.service';
import { auth, requireRole, isRealAdmin } from '../middleware/auth';
import { env } from '../config/env';

const router = Router();

const safeErr = (err: unknown, fallback: string): string => {
  if (env.NODE_ENV === 'production') {
    console.error('[blockchain.routes]', err instanceof Error ? err.message : err);
    return fallback;
  }
  return err instanceof Error ? err.message : fallback;
};

/**
 * GET /api/blockchain/chain
 * Returns full cryptographic chain and audit summary
 */
router.get('/chain', auth, requireRole('admin'), async (req: Request, res: Response) => {
  if (!isRealAdmin((req as any).user)) {
    return res
      .status(403)
      .json({ success: false, message: 'Forbidden: demo accounts cannot read full audit chain.' });
  }
  try {
    await blockchain.initialize();
    const summary = blockchain.getChainSummary();
    const health = blockchain.getHealthStatus();
    const chain = blockchain.getChain();
    res.json({
      success: true,
      summary,
      health,
      chain,
    });
  } catch (error: unknown) {
    res.status(500).json({ success: false, message: safeErr(error, 'Error fetching chain') });
  }
});

/**
 * GET /api/blockchain/verify
 * Validates the cryptographic integrity of every block across the ledger.
 * Restricted to non-demo admins so internal ledger health/hashes are not exposed.
 */
router.get('/verify', auth, requireRole('admin'), async (req: Request, res: Response) => {
  if (!isRealAdmin((req as any).user)) {
    return res
      .status(403)
      .json({ success: false, message: 'Forbidden: demo accounts cannot verify audit chain.' });
  }
  try {
    await blockchain.initialize();
    const validation = blockchain.isChainValid();
    const summary = blockchain.getChainSummary();
    const health = blockchain.getHealthStatus();
    res.json({
      success: true,
      isValid: validation.isValid,
      brokenBlockIndex: validation.brokenBlockIndex,
      reason: validation.reason,
      summary,
      health,
      verifiedAt: new Date().toISOString(),
    });
  } catch (error: unknown) {
    res.status(500).json({ success: false, message: safeErr(error, 'Error verifying chain') });
  }
});

/**
 * POST /api/blockchain/log
 * Seals an arbitrary event into an immutable block.
 * Strictly admin-only (non-demo) to prevent ledger poisoning.
 */
router.post('/log', auth, requireRole('admin'), async (req: Request, res: Response) => {
  if (!isRealAdmin((req as any).user)) {
    return res
      .status(403)
      .json({ success: false, message: 'Forbidden: demo accounts cannot append ledger blocks.' });
  }
  try {
    const { blockType, data } = req.body;
    if (!blockType || !data) {
      return res.status(400).json({ success: false, message: 'blockType and data are required.' });
    }

    const validTypes: BlockType[] = [
      'GENESIS',
      'TELEMETRY_LOG',
      'PRESCRIPTION_AUDIT',
      'ACTUATOR_OVERRIDE',
      'USER_CREDIBILITY',
      'SECURITY_EVENT',
    ];

    if (!validTypes.includes(blockType)) {
      return res.status(400).json({ success: false, message: `Invalid blockType: ${blockType}` });
    }

    const newBlock = await blockchain.addBlock(blockType, data);
    res.status(201).json({
      success: true,
      message: 'Event cryptographically sealed in AgriFlux Blockchain Ledger.',
      block: newBlock,
    });
  } catch (error: unknown) {
    res.status(500).json({ success: false, message: safeErr(error, 'Failed to seal block') });
  }
});

/**
 * GET /api/blockchain/certificate/:index
 * Issues a cryptographic compliance certificate.
 * Admin-only (non-demo) so users cannot enumerate other users' audit records.
 */
router.get(
  '/certificate/:index',
  auth,
  requireRole('admin'),
  async (req: Request, res: Response) => {
    if (!isRealAdmin((req as any).user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: demo accounts cannot read audit certificates.',
      });
    }
    try {
      await blockchain.initialize();
      const rawIndex = Array.isArray(req.params.index)
        ? String(req.params.index[0])
        : String(req.params.index);
      const index = parseInt(rawIndex, 10);
      if (isNaN(index)) {
        return res.status(400).json({ success: false, message: 'Valid block index required.' });
      }

      const cert = blockchain.generateCertificate(index);
      if (!cert) {
        return res
          .status(404)
          .json({ success: false, message: `Block #${index} not found in blockchain ledger.` });
      }

      res.json({
        success: true,
        certificate: cert,
      });
    } catch (error: unknown) {
      res
        .status(500)
        .json({ success: false, message: safeErr(error, 'Failed to generate certificate.') });
    }
  }
);

export default router;
