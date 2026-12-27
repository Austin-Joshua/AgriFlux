/**
 * One-time safe migration: reset emailVerified=true -> false for legacy password accounts
 * that were never verified through Google (no googleId recorded).
 *
 * Usage:
 *   npx ts-node src/scripts/reset-unverified-email-flags.ts          # dry run (default, no writes)
 *   npx ts-node src/scripts/reset-unverified-email-flags.ts --apply  # apply updates
 */
import dotenv from 'dotenv';
import path from 'path';
import mongoose from 'mongoose';
import User from '../../../Database/Models/User';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export interface ResetEmailFlagsResult {
  dryRun: boolean;
  matchedCount: number;
  modifiedCount: number;
  maskedAccounts: string[];
}

const maskEmail = (email?: string): string => {
  if (!email) return '(no email)';
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  return `${local.slice(0, 2)}***@${domain}`;
};

export async function resetUnverifiedEmailFlags(options: {
  apply?: boolean;
}): Promise<ResetEmailFlagsResult> {
  const apply = Boolean(options.apply);
  const filter = {
    emailVerified: true,
    $or: [{ googleId: { $exists: false } }, { googleId: null }, { googleId: '' }],
  };

  const targets = await User.find(filter).select('_id email role').lean();
  const maskedAccounts = targets.map(
    (u: any) => `${maskEmail(u.email)} (${String(u.role || 'farmer')})`
  );

  if (!apply || targets.length === 0) {
    return {
      dryRun: !apply,
      matchedCount: targets.length,
      modifiedCount: 0,
      maskedAccounts,
    };
  }

  const updateRes = await User.updateMany(filter, { $set: { emailVerified: false } });
  return {
    dryRun: false,
    matchedCount: targets.length,
    modifiedCount: updateRes.modifiedCount ?? 0,
    maskedAccounts,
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
    const result = await resetUnverifiedEmailFlags({ apply });
    console.log(
      result.dryRun
        ? `[DRY RUN] Would set emailVerified=false on ${result.matchedCount} account(s).`
        : `[APPLIED] Updated ${result.modifiedCount} of ${result.matchedCount} account(s) to emailVerified=false.`
    );
    for (const row of result.maskedAccounts) {
      console.log(`  - ${row}`);
    }
    if (result.dryRun && result.matchedCount > 0) {
      console.log('Re-run with --apply to write changes.');
    }
  } finally {
    await mongoose.disconnect();
    if (modelMongoose.connection.readyState !== 0) {
      await modelMongoose.disconnect();
    }
  }
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error('Migration failed:', err.message);
    process.exit(1);
  });
}
