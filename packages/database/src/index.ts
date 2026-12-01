// Point d'entrée de @cecaw/database : client Prisma (adaptateur PostgreSQL), types et gardes.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.ts';

export * from './generated/prisma/client.ts';
export { DATABASE_MARKERS, EnvironmentGuardError, assertDatabaseKind } from './guard.ts';
export { databaseNameOf, findRepoRoot, loadRootEnv, requireEnv } from './env.ts';
export { resetTestDatabase } from './reset-test.ts';

/**
 * Session PostgreSQL en UTC (règle 10) : Prisma transmet les dates des requêtes SQL brutes sans
 * fuseau, en UTC ; un fuseau de session local (ex. Africa/Lagos) les décalerait d'une heure.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString, options: '-c TimeZone=UTC' }),
  });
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
  'CECAW360_IMPORT_REJECT_KEPT',
] as const;

export function isProtectionViolation(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return PROTECTION_ERROR_PREFIXES.some((p) => text.includes(p));
}
