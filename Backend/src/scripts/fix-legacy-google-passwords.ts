/**
 * One-time safe migration: replace legacy predictable Google-auth passwords
 * (bcrypt(googleId + '_google_auth')) with random 32-byte CSPRNG hashes (cost 12)
 * and bump tokenVersion to invalidate any sessions created with the legacy password.
 *
 * Usage:
 *   npx ts-node src/scripts/fix-legacy-google-passwords.ts          # dry run (default, no writes)
 *   npx ts-node src/scripts/fix-legacy-google-passwords.ts --apply  # apply updates
 */
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'path';
import mongoose from 'mongoose';
import User from '../../../Database/Models/User';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export interface FixLegacyGooglePasswordsResult {
  dryRun: boolean;
  scannedCount: number;
  matchedCount: number;
  modifiedCount: number;
  skippedCount: number;
  failedCount: number;
  maskedAccounts: string[];
  maskedFailed: string[];
}

export const maskEmail = (email?: string): string => {
  if (!email) return '(no email)';
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  return local.length > 2 ? `${local.slice(0, 2)}***@${domain}` : `***@${domain}`;
};

export async function fixLegacyGooglePasswords(options: {
  apply?: boolean;
}): Promise<FixLegacyGooglePasswordsResult> {
  const apply = Boolean(options.apply);
  const candidates = await User.find({
    googleId: { $exists: true, $nin: [null, ''] },
  })
    .select('+password _id email role googleId tokenVersion')
    .lean();

  const matched: any[] = [];
  for (const u of candidates as any[]) {
    if (typeof u.password !== 'string' || typeof u.googleId !== 'string') continue;
    const isLegacy = await bcrypt.compare(`${u.googleId}_google_auth`, u.password);
    if (isLegacy) matched.push(u);
  }

  const maskedAccounts = matched.map(
    (u: any) => `${maskEmail(u.email)} (${String(u.role || 'farmer')})`
  );

  if (!apply || matched.length === 0) {
    return {
      dryRun: !apply,
      scannedCount: candidates.length,
      matchedCount: matched.length,
      modifiedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      maskedAccounts,
      maskedFailed: [],
    };
  }

  let modifiedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const maskedFailed: string[] = [];

  for (const u of matched) {
    try {
      const randomHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
      // Compare-and-swap on the scanned password hash so concurrent password changes are never clobbered.
      const res = await User.updateOne(
        { _id: u._id, password: u.password },
        {
          $set: { password: randomHash },
          $inc: { tokenVersion: 1 },
        }
      );
      if ((res.modifiedCount ?? 0) > 0) {
        modifiedCount += res.modifiedCount ?? 0;
      } else {
        skippedCount += 1;
      }
    } catch {
      failedCount += 1;
      maskedFailed.push(`${maskEmail(u.email)} (${String(u.role || 'farmer')})`);
    }
  }

  return {
    dryRun: false,
    scannedCount: candidates.length,
    matchedCount: matched.length,
    modifiedCount,
    skippedCount,
    failedCount,
    maskedAccounts,
    maskedFailed,
  };
}

async function runCli() {
  const apply = process.argv.includes('--apply');
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is required to run this migration.');
    process.exit(1);
  }

  const modelMongoose = User.db.base;
  await modelMongoose.connect(uri);
  try {
    const result = await fixLegacyGooglePasswords({ apply });
    console.log(
      result.dryRun
        ? `[DRY RUN] Scanned ${result.scannedCount} Google account(s); would rotate ${result.matchedCount} legacy password hash(es).`
        : `[APPLIED] Scanned ${result.scannedCount} Google account(s); rotated ${result.modifiedCount} of ${result.matchedCount} (skipped: ${result.skippedCount}, failed: ${result.failedCount}).`
    );
    for (const row of result.maskedAccounts) {
      console.log(`  - ${row}`);
    }
    if (result.maskedFailed.length > 0) {
      console.error('Failed accounts (safe to re-run):');
      for (const row of result.maskedFailed) {
        console.error(`  - ${row}`);
      }
      process.exitCode = 1;
    }
    if (result.dryRun && result.matchedCount > 0) {
      console.log('Re-run with --apply to write changes.');
    }
  } finally {
    if (modelMongoose !== mongoose && modelMongoose.connection.readyState !== 0) {
      await modelMongoose.disconnect();
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error('Migration failed:', err?.name || 'Error');
    process.exit(1);
  });
}
