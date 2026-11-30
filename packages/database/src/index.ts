// Point d'entrée de @cecaw/database : client Prisma (adaptateur PostgreSQL), types et gardes.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.ts';

export * from './generated/prisma/client.ts';
export { DATABASE_MARKERS, EnvironmentGuardError, assertDatabaseKind } from './guard.ts';
export { databaseNameOf, findRepoRoot, loadRootEnv, requireEnv } from './env.ts';
export { resetTestDatabase } from './reset-test.ts';

export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

/** Erreurs levées par les triggers de protection (migration protections_append_only). */
export const PROTECTION_ERROR_PREFIXES = [
  'CECAW360_APPEND_ONLY',
  'CECAW360_REPORT_FROZEN',
  'CECAW360_EVIDENCE_FROZEN',
  'CECAW360_VERIFICATION_FROZEN',
  'CECAW360_DISCREPANCY_FROZEN',
  'CECAW360_ACTION_KEPT',
  'CECAW360_PROMISE_KEPT',
] as const;

export function isProtectionViolation(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return PROTECTION_ERROR_PREFIXES.some((p) => text.includes(p));
}
