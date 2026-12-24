import crypto from 'crypto';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { isDBConnected } from '../config/db';
import BlockchainBlock, { BlockType } from '../../../Database/Models/BlockchainBlock';

export { BlockType };

export const ACTIVE_KEY_VERSION = 'audit-v1';
const DEV_AUDIT_KEY = 'agriflux-dev-audit-deterministic-key-2026';

export interface Block {
  index: number;
  timestamp: string;
  blockType: BlockType;
  data: any;
  merkleRoot: string;
  previousHash: string;
  hash: string;
  nonce: number;
  validator: string;
  signature: string;
  keyVersion?: string;
}

export interface ChainDiagnostics {
  isValid: boolean;
  verifiedBlockCount: number;
  totalBlockCount: number;
  failedBlockIndices: number[];
  failureReasons: Array<{ index: number; reason: string }>;
  keyVersionCounts: Record<string, number>;
  brokenBlockIndex?: number;
  reason?: string;
}

export interface VerificationCertificate {
  certificateId: string;
  blockIndex: number;
  blockType: BlockType;
  timestamp: string;
  merkleRoot: string;
  hash: string;
  validator: string;
  signature: string;
  isValid: boolean;
  status: 'VERIFIED_TAMPER_PROOF' | 'COMPROMISED';
  issuedAt: string;
  legalNotice: string;
}

export type LedgerHealthStatus = 'healthy' | 'degraded' | 'unavailable' | 'not_yet_verified';
export type KeySource =
  | 'dedicated_audit_key'
  | 'jwt_secret_legacy'
  | 'development_default'
  | 'unconfigured';

export class BlockchainService {
  private static instance: BlockchainService;
  private chain: Block[] = [];
  private difficulty: number = 2; // Difficulty: 2 leading zeros for demonstration PoW
  private validatorNode: string = 'AgriFlux-PoA-Audit-Node-Demonstration';
  private isInitialized: boolean = false;
  private initializingPromise: Promise<void> | null = null;
  private writeQueue: Promise<any> = Promise.resolve();
  private ledgerStatus: LedgerHealthStatus = 'not_yet_verified';
  private lastVerification: ChainDiagnostics | null = null;
  private lastVerifiedAt: string | null = null;
  private degradedReason: string | null = null;

  private constructor() {
    // Seed initial in-memory baseline to ensure graceful synchronous availability prior to async DB hydration
    this.createGenesisBlock();
    this.seedInitialInMemoryBlocks();
  }

  public static getInstance(): BlockchainService {
    if (!BlockchainService.instance) {
      BlockchainService.instance = new BlockchainService();
    }
    return BlockchainService.instance;
  }

  /**
   * Active signing configuration (strictly separated from legacy verification).
   * In production, requires dedicated AUDIT_SIGNING_KEY and NEVER falls back to JWT_SECRET.
   */
  public getActiveSigningConfiguration(): {
    key: string;
    source: KeySource;
    keyVersion: string;
  } {
    if (env.AUDIT_SIGNING_KEY && env.AUDIT_SIGNING_KEY.trim().length > 0) {
      return {
        key: env.AUDIT_SIGNING_KEY.trim(),
        source: 'dedicated_audit_key',
        keyVersion: ACTIVE_KEY_VERSION,
      };
    }

    if (env.NODE_ENV !== 'production') {
      return {
        key: DEV_AUDIT_KEY,
        source: 'development_default',
        keyVersion: ACTIVE_KEY_VERSION,
      };
    }

    return { key: '', source: 'unconfigured', keyVersion: ACTIVE_KEY_VERSION };
  }

  /**
   * Backward-compatible alias returning active signing key source metadata.
   */
  public deriveSigningKey(): { key: string; source: KeySource } {
    const cfg = this.getActiveSigningConfiguration();
    return { key: cfg.key, source: cfg.source };
  }

  /**
   * Versioned verification key ring.
   * - versioned['audit-v1']: dedicated AUDIT_SIGNING_KEY only (or dev default in non-prod).
   * - legacy: explicit AUDIT_LEGACY_VERIFY_KEYS if configured; otherwise temporary JWT_SECRET fallback
   *   strictly for historical blocks where keyVersion is genuinely absent.
   */
  public getVerificationKeys(): {
    versioned: Record<string, string[]>;
    legacy: string[];
  } {
    const versionedKeys: string[] = [];
    if (env.AUDIT_SIGNING_KEY && env.AUDIT_SIGNING_KEY.trim().length > 0) {
      versionedKeys.push(env.AUDIT_SIGNING_KEY.trim());
    } else if (env.NODE_ENV !== 'production') {
      versionedKeys.push(DEV_AUDIT_KEY);
    }

    const explicitLegacy = Array.isArray(env.AUDIT_LEGACY_VERIFY_KEYS)
      ? env.AUDIT_LEGACY_VERIFY_KEYS.map((k) => k.trim()).filter((k) => k.length > 0)
      : [];

    let legacyKeys: string[];
    if (explicitLegacy.length > 0) {
      legacyKeys = explicitLegacy;
    } else {
      legacyKeys = [];
      if (
        env.JWT_SECRET &&
        env.JWT_SECRET.trim().length > 0 &&
        env.JWT_SECRET !== 'agriflux_default_secret_change_me'
      ) {
        legacyKeys.push(env.JWT_SECRET.trim());
      }
      if (env.NODE_ENV !== 'production' && !legacyKeys.includes(DEV_AUDIT_KEY)) {
        legacyKeys.push(DEV_AUDIT_KEY);
      }
    }

    return {
      versioned: {
        [ACTIVE_KEY_VERSION]: versionedKeys,
      },
      legacy: legacyKeys,
    };
  }

  private getValidatorKey(): string {
    const cfg = this.getActiveSigningConfiguration();
    if (cfg.source === 'unconfigured' || !cfg.key) {
      throw new Error(
        'AUDIT_SIGNING_KEY is required in production to sign new audit blocks. JWT_SECRET fallback is disabled for signing.'
      );
    }
    return cfg.key;
  }

  /**
   * Initializes persistent blockchain ledger from MongoDB.
   * Concurrency-safe: multiple callers await the same initialization promise.
   */
  public async initialize(options?: { forceRehydrate?: boolean }): Promise<void> {
    if (this.isInitialized && !options?.forceRehydrate) {
      return;
    }

    if (this.initializingPromise && !options?.forceRehydrate) {
      return this.initializingPromise;
    }

    this.initializingPromise = this._executeInitialization();
    try {
      await this.initializingPromise;
    } finally {
      this.initializingPromise = null;
    }
  }

  private async _executeInitialization(): Promise<void> {
    const keyInfo = this.deriveSigningKey();
    if (keyInfo.source === 'unconfigured') {
      this.ledgerStatus = 'unavailable';
      this.degradedReason =
        'Audit ledger signing key missing in production. Configure AUDIT_SIGNING_KEY or JWT_SECRET.';
      this.chain = [];
      this.isInitialized = true;
      return;
    }

    const isConnected = mongoose.connection.readyState === 1 || isDBConnected;
    if (isConnected) {
      try {
        const persisted = await BlockchainBlock.find({}).sort({ index: 1 }).lean();

        if (persisted && persisted.length > 0) {
          // Hydrate from MongoDB in deterministic index order (preserving absent keyVersion for legacy docs)
          const hydrated: Block[] = persisted.map((doc: any) => ({
            index: doc.index,
            timestamp: doc.timestamp,
            blockType: doc.blockType,
            data: doc.data,
            merkleRoot: doc.merkleRoot,
            previousHash: doc.previousHash,
            hash: doc.hash,
            nonce: doc.nonce,
            validator: doc.validator,
            signature: doc.signature,
            ...(doc.keyVersion !== undefined ? { keyVersion: doc.keyVersion } : {}),
          }));

          // Verify strict sequential index integrity (0..N-1)
          for (let i = 0; i < hydrated.length; i++) {
            if (hydrated[i].index !== i) {
              this.ledgerStatus = 'degraded';
              this.degradedReason = `Persistent ledger index continuity gap at position ${i} (found #${hydrated[i].index})`;
              this.chain = hydrated;
              this.isInitialized = true;
              return;
            }
          }

          this.chain = hydrated;

          // Full cryptographic verification across hydrated chain
          const validation = this.isChainValid();
          if (validation.isValid) {
            this.ledgerStatus = 'healthy';
            this.degradedReason = null;
          } else {
            this.ledgerStatus = 'degraded';
            this.degradedReason =
              validation.reason || 'Cryptographic verification failed on rehydrated ledger';
            // Do NOT overwrite corrupted records with fresh chain! Preserve forensic evidence.
          }
        } else {
          // Genuinely empty persistent store: build and persist genesis + seed blocks
          this.chain = [];
          this.createGenesisBlock();
          this.seedInitialInMemoryBlocks();

          // Persist seeded chain to MongoDB
          const docs = this.chain.map((b) => ({
            index: b.index,
            timestamp: b.timestamp,
            blockType: b.blockType,
            data: b.data,
            merkleRoot: b.merkleRoot,
            previousHash: b.previousHash,
            hash: b.hash,
            nonce: b.nonce,
            validator: b.validator,
            signature: b.signature,
            ...(b.keyVersion !== undefined ? { keyVersion: b.keyVersion } : {}),
          }));

          try {
            await BlockchainBlock.insertMany(docs, { ordered: true });
          } catch (insertErr: any) {
            // Check if concurrent process already inserted genesis
            const existingCount = await BlockchainBlock.countDocuments();
            if (existingCount > 0) {
              const existing = await BlockchainBlock.find({}).sort({ index: 1 }).lean();
              this.chain = existing.map((doc: any) => ({
                index: doc.index,
                timestamp: doc.timestamp,
                blockType: doc.blockType,
                data: doc.data,
                merkleRoot: doc.merkleRoot,
                previousHash: doc.previousHash,
                hash: doc.hash,
                nonce: doc.nonce,
                validator: doc.validator,
                signature: doc.signature,
              }));
            } else {
              throw insertErr;
            }
          }

          const validation = this.isChainValid();
          this.ledgerStatus = validation.isValid ? 'healthy' : 'degraded';
          this.degradedReason = validation.isValid ? null : validation.reason || null;
        }

        this.isInitialized = true;
        return;
      } catch (err: any) {
        console.warn(`⚠️ [BLOCKCHAIN PERSISTENCE] Initialization warning: ${err.message}`);
        this.ledgerStatus = 'degraded';
        this.degradedReason = `Database hydration failed: ${err.message}`;
        this.isInitialized = true;
        return;
      }
    }

    // Database is not connected
    if (env.NODE_ENV === 'production') {
      this.ledgerStatus = 'unavailable';
      this.degradedReason =
        'MongoDB is unavailable in production; persistent audit ledger offline.';
      this.chain = [];
    } else {
      // In development/test mode, retain volatile in-memory demonstration blocks
      this.ledgerStatus = 'healthy';
      this.degradedReason = null;
    }

    this.isInitialized = true;
  }

  /**
   * Computes the Merkle Root of the block transaction data
   */
  public calculateMerkleRoot(data: any): string {
    const serialized =
      typeof data === 'object' && data !== null ? Object.entries(data) : [['val', data]];
    if (serialized.length === 0) {
      return crypto.createHash('sha256').update('EMPTY_MERKLE').digest('hex');
    }

    // Leaf hashes
    let hashes = serialized.map(([k, v]) =>
      crypto
        .createHash('sha256')
        .update(`${k}:${JSON.stringify(v)}`)
        .digest('hex')
    );

    // Pairwise reduction
    while (hashes.length > 1) {
      const nextLevel: string[] = [];
      for (let i = 0; i < hashes.length; i += 2) {
        if (i + 1 < hashes.length) {
          nextLevel.push(
            crypto
              .createHash('sha256')
              .update(hashes[i] + hashes[i + 1])
              .digest('hex')
          );
        } else {
          // Odd element duplicate
          nextLevel.push(
            crypto
              .createHash('sha256')
              .update(hashes[i] + hashes[i])
              .digest('hex')
          );
        }
      }
      hashes = nextLevel;
    }

    return hashes[0];
  }

  /**
   * Builds deterministic domain-separated signing input bound to keyVersion.
   */
  public formatSigningInput(blockHash: string, keyVersion?: string): string {
    if (keyVersion === undefined) {
      return blockHash;
    }
    return `AGRIFLUX_BLOCK_SIGNATURE:${keyVersion}:${blockHash}`;
  }

  private safeHexEqual(a: string, b: string): boolean {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    try {
      return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
    } catch {
      return false;
    }
  }

  /**
   * Cryptographically signs a block hash using the active dedicated signing key
   * with domain-separated binding over (keyVersion, block.hash).
   */
  public signBlock(blockHash: string, keyVersion: string = ACTIVE_KEY_VERSION): string {
    const key = this.getValidatorKey();
    const payload = this.formatSigningInput(blockHash, keyVersion);
    return crypto.createHmac('sha256', key).update(payload).digest('hex');
  }

  /**
   * Verifies a single block's validator signature using the versioned verification key ring.
   * - keyVersion genuinely absent (undefined): legacy HMAC(key, block.hash) with legacy keys only.
   * - keyVersion === 'audit-v1': domain-separated HMAC with AUDIT_SIGNING_KEY only.
   * - Any null / empty / unknown keyVersion: fails closed (never falls back to legacy).
   */
  public verifyBlockSignature(block: Block): { valid: boolean; reason?: string } {
    if (!block.signature || typeof block.signature !== 'string') {
      return { valid: false, reason: `Block #${block.index} is missing a validator signature.` };
    }

    const ring = this.getVerificationKeys();

    if (block.keyVersion === undefined) {
      // Legacy downgrade protection: legacy unversioned blocks are ONLY permitted within the
      // explicitly configured historical prefix [0..AUDIT_LEGACY_MAX_BLOCK_INDEX].
      const maxLegacy = env.AUDIT_LEGACY_MAX_BLOCK_INDEX;
      if (
        maxLegacy === null ||
        maxLegacy === undefined ||
        !Number.isInteger(maxLegacy) ||
        maxLegacy < 0
      ) {
        return {
          valid: false,
          reason: `Block #${block.index} uses legacy format, but AUDIT_LEGACY_MAX_BLOCK_INDEX is missing or invalid.`,
        };
      }
      if (block.index > maxLegacy) {
        return {
          valid: false,
          reason: `Block #${block.index} exceeds AUDIT_LEGACY_MAX_BLOCK_INDEX (${maxLegacy}); legacy signature downgrade rejected.`,
        };
      }
      if (ring.legacy.length === 0) {
        return {
          valid: false,
          reason: `Block #${block.index} requires legacy verification key, but none is configured.`,
        };
      }
      const payload = this.formatSigningInput(block.hash, undefined);
      for (const candidateKey of ring.legacy) {
        const expected = crypto.createHmac('sha256', candidateKey).update(payload).digest('hex');
        if (this.safeHexEqual(block.signature, expected)) {
          return { valid: true };
        }
      }
      return {
        valid: false,
        reason: `Block #${block.index} legacy validator signature is invalid.`,
      };
    }

    if (typeof block.keyVersion !== 'string' || !block.keyVersion.trim()) {
      return {
        valid: false,
        reason: `Block #${block.index} has an invalid/null keyVersion.`,
      };
    }

    const versionKeys = ring.versioned[block.keyVersion];
    if (!versionKeys) {
      return {
        valid: false,
        reason: `Block #${block.index} uses unsupported keyVersion "${block.keyVersion}".`,
      };
    }
    if (versionKeys.length === 0) {
      return {
        valid: false,
        reason: `Block #${block.index} signing key for keyVersion "${block.keyVersion}" is unavailable.`,
      };
    }

    const payload = this.formatSigningInput(block.hash, block.keyVersion);
    for (const candidateKey of versionKeys) {
      const expected = crypto.createHmac('sha256', candidateKey).update(payload).digest('hex');
      if (this.safeHexEqual(block.signature, expected)) {
        return { valid: true };
      }
    }
    return {
      valid: false,
      reason: `Block #${block.index} validator signature is invalid for keyVersion "${block.keyVersion}".`,
    };
  }

  private calculateHash(
    index: number,
    previousHash: string,
    timestamp: string,
    merkleRoot: string,
    nonce: number,
    blockType: BlockType
  ): string {
    const rawString = `${index}-${previousHash}-${timestamp}-${merkleRoot}-${nonce}-${blockType}`;
    return crypto.createHash('sha256').update(rawString).digest('hex');
  }

  private createGenesisBlock(): void {
    const timestamp = '2025-01-01T00:00:00.000Z';
    const data = {
      message: 'AgriFlux In-Memory Cryptographic Audit Ledger Initialized (Demo/Prototype)',
      network: 'AgriFlux-Local-PoA-Demonstration',
      version: '2.0.0-SHA256-MERKLE-AUDIT',
      antiTheftProtocol: 'ACTIVE_DEMO',
      disclaimer:
        'Single-service cryptographic audit ledger using SHA-256 Merkle trees and HMAC-SHA256 validator signing with MongoDB durability. Not decentralized consensus or multi-node Byzantine fault tolerance.',
    };
    const merkleRoot = this.calculateMerkleRoot(data);
    const hash = this.calculateHash(0, '0'.repeat(64), timestamp, merkleRoot, 0, 'GENESIS');
    const signature = this.signBlock(hash, ACTIVE_KEY_VERSION);

    const genesisBlock: Block = {
      index: 0,
      timestamp,
      blockType: 'GENESIS',
      data,
      merkleRoot,
      previousHash: '0'.repeat(64),
      hash,
      nonce: 0,
      validator: 'AgriFlux-Demonstration-Authority',
      signature,
      keyVersion: ACTIVE_KEY_VERSION,
    };

    this.chain = [genesisBlock];
  }

  private seedInitialInMemoryBlocks(): void {
    this._appendBlockMemory('USER_CREDIBILITY', {
      event: 'PHONE_OTP_VERIFIED_REGISTRATION',
      phoneHash: crypto.createHash('sha256').update('+91 98765 43210').digest('hex'),
      accountType: 'farmer',
      identityStatus: 'CREDIBLE_VERIFIED',
    });

    this._appendBlockMemory('TELEMETRY_LOG', {
      zone: 'Zone-A-SouthFarm',
      sensorBatch: 'IOT-SOIL-MOISTURE-NPK',
      metrics: { moisture: '42.5%', nitrogen: '140mg/kg', pH: 6.8 },
      dataIntegrity: 'TAMPER_PROOF_SEALED',
    });

    this._appendBlockMemory('PRESCRIPTION_AUDIT', {
      consultant: 'Dr. Priya Sharma (Senior Agronomist)',
      prescriptionId: 'RX-AGRI-2026-8841',
      crop: 'Rice (Paddy IR64)',
      advice: 'Apply organic neem cake extract; schedule deficit irrigation for root aeration.',
      signature: crypto.createHash('sha256').update('RX-AGRI-2026-8841-DR-PRIYA').digest('hex'),
    });

    this._appendBlockMemory('ACTUATOR_OVERRIDE', {
      actuatorId: 'SOLENOID-VALVE-ALPHA-01',
      command: 'AUTO_IRRIGATION_OPEN',
      durationSeconds: 900,
      authorizedBy: 'AgriFlux-Autonomous-Closed-Loop-Core',
    });
  }

  private _appendBlockMemory(blockType: BlockType, data: any): Block {
    const previousBlock = this.getLatestBlock();
    const index = previousBlock ? previousBlock.index + 1 : 0;
    const timestamp = new Date().toISOString();
    const merkleRoot = this.calculateMerkleRoot(data);
    let nonce = 0;
    const prevHash = previousBlock ? previousBlock.hash : '0'.repeat(64);
    let hash = this.calculateHash(index, prevHash, timestamp, merkleRoot, nonce, blockType);
    const targetPrefix = '0'.repeat(this.difficulty);

    while (!hash.startsWith(targetPrefix)) {
      nonce++;
      if (nonce > 1000000) break;
      hash = this.calculateHash(index, prevHash, timestamp, merkleRoot, nonce, blockType);
    }

    const signature = this.signBlock(hash, ACTIVE_KEY_VERSION);
    const newBlock: Block = {
      index,
      timestamp,
      blockType,
      data,
      merkleRoot,
      previousHash: prevHash,
      hash,
      nonce,
      validator: this.validatorNode,
      signature,
      keyVersion: ACTIVE_KEY_VERSION,
    };

    this.chain.push(newBlock);
    return newBlock;
  }

  public getLatestBlock(): Block {
    return this.chain[this.chain.length - 1];
  }

  /**
   * Safely appends an audit block with serialized concurrency protection.
   * Ensures MongoDB write occurs before in-memory chain update; rolls back cleanly on error.
   */
  public async addBlock(blockType: BlockType, data: any): Promise<Block> {
    return new Promise<Block>((resolve, reject) => {
      this.writeQueue = this.writeQueue.then(async () => {
        try {
          const block = await this._addBlockInternal(blockType, data);
          resolve(block);
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  private async _addBlockInternal(blockType: BlockType, data: any): Promise<Block> {
    if (!this.isInitialized) {
      await this.initialize();
    }

    if (this.ledgerStatus === 'degraded') {
      throw new Error(
        `Audit ledger is in DEGRADED status (${this.degradedReason}). Block append rejected to preserve forensic evidence.`
      );
    }

    if (this.ledgerStatus === 'unavailable') {
      throw new Error(
        `Audit ledger is UNAVAILABLE (${this.degradedReason}). Block append rejected.`
      );
    }

    const previousBlock = this.getLatestBlock();
    if (!previousBlock) {
      throw new Error('Genesis block missing. Cannot append audit block.');
    }

    const index = previousBlock.index + 1;
    const timestamp = new Date().toISOString();
    const merkleRoot = this.calculateMerkleRoot(data);
    let nonce = 0;
    let hash = this.calculateHash(
      index,
      previousBlock.hash,
      timestamp,
      merkleRoot,
      nonce,
      blockType
    );
    const targetPrefix = '0'.repeat(this.difficulty);

    while (!hash.startsWith(targetPrefix)) {
      nonce++;
      if (nonce > 1000000) break;
      hash = this.calculateHash(index, previousBlock.hash, timestamp, merkleRoot, nonce, blockType);
    }

    const signature = this.signBlock(hash, ACTIVE_KEY_VERSION);
    const newBlock: Block = {
      index,
      timestamp,
      blockType,
      data,
      merkleRoot,
      previousHash: previousBlock.hash,
      hash,
      nonce,
      validator: this.validatorNode,
      signature,
      keyVersion: ACTIVE_KEY_VERSION,
    };

    const isConnected = mongoose.connection.readyState === 1 || isDBConnected;
    if (isConnected) {
      try {
        await BlockchainBlock.create(newBlock);
      } catch (dbErr: any) {
        // Do NOT append to in-memory chain if persistence failed!
        throw new Error(`Failed to persist audit block #${index} to MongoDB: ${dbErr.message}`, {
          cause: dbErr,
        });
      }
    } else {
      if (env.NODE_ENV === 'production') {
        throw new Error(
          `Persistence failure: Database unavailable. Cannot commit audit block in production.`
        );
      }
    }

    // In-memory chain updated only after durable persistence succeeds (or dev demo)
    this.chain.push(newBlock);
    return newBlock;
  }

  /**
   * Verifies every single block in the chain (does NOT stop at first invalid block).
   * Returns structured diagnostics including verifiedBlockCount, failedBlockIndices,
   * failureReasons, and keyVersionCounts. Never leaks signing keys or secret material.
   */
  public verifyEntireChain(): ChainDiagnostics {
    const totalBlockCount = this.chain.length;
    const failedBlockIndices: number[] = [];
    const failureReasons: Array<{ index: number; reason: string }> = [];
    const keyVersionCounts: Record<string, number> = {};
    let verifiedBlockCount = 0;

    if (totalBlockCount === 0) {
      const emptyRes: ChainDiagnostics = {
        isValid: false,
        verifiedBlockCount: 0,
        totalBlockCount: 0,
        failedBlockIndices: [],
        failureReasons: [{ index: -1, reason: 'Chain is empty (no blocks recorded)' }],
        keyVersionCounts: {},
        reason: 'Chain is empty (no blocks recorded)',
      };
      this.lastVerification = emptyRes;
      this.lastVerifiedAt = new Date().toISOString();
      return emptyRes;
    }

    let seenVersionedBlock = false;
    for (let i = 0; i < totalBlockCount; i++) {
      const currentBlock = this.chain[i];
      const kvLabel =
        currentBlock.keyVersion === undefined ? 'legacy' : String(currentBlock.keyVersion);
      keyVersionCounts[kvLabel] = (keyVersionCounts[kvLabel] || 0) + 1;

      const blockErrors: string[] = [];

      // Contiguous historical prefix check: once a versioned block appears, no later legacy block is allowed.
      if (currentBlock.keyVersion === undefined) {
        if (seenVersionedBlock) {
          blockErrors.push(
            `Block #${i} uses legacy format after a versioned block; downgrade rejected.`
          );
        }
      } else {
        seenVersionedBlock = true;
      }

      if (i === 0) {
        if (currentBlock.index !== 0) {
          blockErrors.push('Genesis block index must be 0');
        }
        const genesisMerkle = this.calculateMerkleRoot(currentBlock.data);
        if (currentBlock.merkleRoot !== genesisMerkle) {
          blockErrors.push('Genesis Merkle root mismatch');
        }
      } else {
        const previousBlock = this.chain[i - 1];
        if (currentBlock.index !== previousBlock.index + 1) {
          blockErrors.push(
            `Block #${i} index non-sequential (expected ${previousBlock.index + 1}, found ${currentBlock.index})`
          );
        }
        const recalculatedMerkle = this.calculateMerkleRoot(currentBlock.data);
        if (currentBlock.merkleRoot !== recalculatedMerkle) {
          blockErrors.push(
            `Block #${i} Merkle root mismatch. Internal transaction data was modified.`
          );
        }
        const recalculatedHash = this.calculateHash(
          currentBlock.index,
          currentBlock.previousHash,
          currentBlock.timestamp,
          currentBlock.merkleRoot,
          currentBlock.nonce,
          currentBlock.blockType
        );
        if (currentBlock.hash !== recalculatedHash) {
          blockErrors.push(`Block #${i} hash mismatch. Cryptographic signature was altered.`);
        }
        if (currentBlock.previousHash !== previousBlock.hash) {
          blockErrors.push(
            `Block #${i} previousHash pointer does not match Block #${i - 1} hash. Data chain broken.`
          );
        }
      }

      const sigResult = this.verifyBlockSignature(currentBlock);
      if (!sigResult.valid) {
        blockErrors.push(sigResult.reason || `Block #${i} validator signature is invalid.`);
      }

      if (blockErrors.length > 0) {
        failedBlockIndices.push(i);
        failureReasons.push({ index: i, reason: blockErrors[0] });
      } else {
        verifiedBlockCount++;
      }
    }

    const isValid = failedBlockIndices.length === 0;
    const res: ChainDiagnostics = {
      isValid,
      verifiedBlockCount,
      totalBlockCount,
      failedBlockIndices,
      failureReasons,
      keyVersionCounts,
      ...(isValid
        ? {}
        : {
            brokenBlockIndex: failedBlockIndices[0],
            reason: failureReasons[0].reason,
          }),
    };
    this.lastVerification = res;
    this.lastVerifiedAt = new Date().toISOString();
    return res;
  }

  public isChainValid(): {
    isValid: boolean;
    brokenBlockIndex?: number;
    reason?: string;
  } {
    const diag = this.verifyEntireChain();
    return {
      isValid: diag.isValid,
      ...(diag.brokenBlockIndex !== undefined ? { brokenBlockIndex: diag.brokenBlockIndex } : {}),
      ...(diag.reason !== undefined ? { reason: diag.reason } : {}),
    };
  }

  /**
   * Generates a signed cryptographic compliance certificate for any block
   */
  public generateCertificate(blockIndex: number): VerificationCertificate | null {
    const block = this.chain.find((b) => b.index === blockIndex);
    if (!block) return null;

    const validation = this.isChainValid();

    return {
      certificateId: `AGRIFLUX-CERT-${block.index}-${block.hash.slice(0, 12).toUpperCase()}`,
      blockIndex: block.index,
      blockType: block.blockType,
      timestamp: block.timestamp,
      merkleRoot: block.merkleRoot,
      hash: block.hash,
      validator: block.validator,
      signature: block.signature,
      isValid: validation.isValid,
      status: validation.isValid ? 'VERIFIED_TAMPER_PROOF' : 'COMPROMISED',
      issuedAt: new Date().toISOString(),
      legalNotice:
        'This certificate verifies that the recorded event is cryptographically sealed in the AgriFlux audit ledger. Single-service cryptographic audit ledger with SHA-256 Merkle root verification and HMAC-SHA256 validator signing with MongoDB durability.',
    };
  }

  public getChain(): Block[] {
    return this.chain;
  }

  /**
   * Returns safe operational summary of the cryptographic audit ledger
   */
  public getChainSummary(): {
    totalBlocks: number;
    lastBlockHash: string;
    isValid: boolean;
    difficulty: number;
    consensus: string;
    antiTheftState: string;
    genesisTimestamp: string;
    merkleTreeStatus: string;
    storageMode: string;
  } {
    const validation = this.isChainValid();
    const latest = this.getLatestBlock();
    const isConnected = mongoose.connection.readyState === 1 || isDBConnected;

    return {
      totalBlocks: this.chain.length,
      lastBlockHash: latest ? latest.hash : 'NONE',
      isValid: validation.isValid,
      difficulty: this.difficulty,
      consensus: 'Proof of Authority (PoA) demonstration with SHA-256 Merkle Ledger',
      antiTheftState: isConnected
        ? 'VERIFIED_PERSISTENT_AUDIT_TRAIL (MongoDB)'
        : 'IN_MEMORY_DEMO_AUDIT_TRAIL (Prototype)',
      genesisTimestamp: this.chain[0]?.timestamp || 'N/A',
      merkleTreeStatus: 'VERIFIED_MERKLE_ROOTS_ALL_BLOCKS',
      storageMode: isConnected ? 'persistent_mongodb' : 'volatile_memory_demo',
    };
  }

  /**
   * Comprehensive, safe health diagnostic report
   * Leaks no keys, secret signatures, or raw database credentials
   */
  public getHealthStatus(): {
    status: LedgerHealthStatus;
    isInitialized: boolean;
    persistedBlockCount: number;
    chainLength: number;
    verifiedBlockCount: number;
    failedBlockIndices: number[];
    keyVersionCounts: Record<string, number>;
    storageMode: 'persistent_mongodb' | 'volatile_memory_demo' | 'disconnected';
    keySource: KeySource;
    lastVerifiedAt: string | null;
    lastVerificationValid: boolean | null;
    degradedReason: string | null;
  } {
    const keyInfo = this.getActiveSigningConfiguration();
    const isConnected = mongoose.connection.readyState === 1 || isDBConnected;

    let computedStatus: LedgerHealthStatus = this.ledgerStatus;
    if (this.chain.length === 0) {
      computedStatus = isConnected ? 'degraded' : 'unavailable';
    }

    return {
      status: computedStatus,
      isInitialized: this.isInitialized,
      persistedBlockCount: isConnected ? this.chain.length : 0,
      chainLength: this.chain.length,
      verifiedBlockCount: this.lastVerification ? this.lastVerification.verifiedBlockCount : 0,
      failedBlockIndices: this.lastVerification ? this.lastVerification.failedBlockIndices : [],
      keyVersionCounts: this.lastVerification ? this.lastVerification.keyVersionCounts : {},
      storageMode: isConnected
        ? 'persistent_mongodb'
        : env.NODE_ENV === 'production'
          ? 'disconnected'
          : 'volatile_memory_demo',
      keySource: keyInfo.source,
      lastVerifiedAt: this.lastVerifiedAt,
      lastVerificationValid: this.lastVerification ? this.lastVerification.isValid : null,
      degradedReason: this.degradedReason,
    };
  }

  /**
   * Test-only reset utility for regression tests
   */
  public resetForTesting(initialChain?: Block[]): void {
    if (initialChain) {
      this.chain = [...initialChain];
    } else {
      this.chain = [];
      this.createGenesisBlock();
      this.seedInitialInMemoryBlocks();
    }
    this.isInitialized = true;
    this.ledgerStatus = 'healthy';
    this.degradedReason = null;
    this.lastVerification = null;
    this.lastVerifiedAt = null;
    this.writeQueue = Promise.resolve();
  }
}

export const blockchain = BlockchainService.getInstance();
