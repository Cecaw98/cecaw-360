// Idempotence des créations sensibles (règle 9, §4.13).
// - même clé + même requête  -> la réponse enregistrée est renvoyée, rien n'est recréé ;
// - même clé + autre requête -> 422 IDEMPOTENCY_CONFLICT ;
// - l'action et l'enregistrement de la clé sont dans la MÊME transaction, sérialisée par un
//   verrou consultatif sur (utilisateur, clé) : deux envois simultanés ne créent qu'un objet.
import type { Prisma, PrismaClient } from '@cecaw/database';
import type { FastifyRequest } from 'fastify';
import { AppError } from '../../lib/errors.js';
import { canonicalJson, sha256 } from '../../lib/hash.js';

export const IDEMPOTENCY_HEADER = 'idempotency-key';
const KEY_FORMAT = /^[A-Za-z0-9_-]{8,128}$/;
const RETENTION_DAYS = 7;

export interface IdempotentResult<T> {
  status: number;
  body: T;
  replayed: boolean;
}

export function idempotencyKeyOf(request: FastifyRequest): string {
  const key = request.headers[IDEMPOTENCY_HEADER];
  if (typeof key !== 'string' || !KEY_FORMAT.test(key)) {
    throw new AppError(
      'VALIDATION_ERROR',
      'En-tête Idempotency-Key requis (8 à 128 caractères alphanumériques) pour cette création.',
    );
  }
  return key;
}

export class IdempotencyService {
  constructor(private readonly prisma: PrismaClient) {}

  async execute<T>(
    input: { userId: string; key: string; method: string; route: string; payload: unknown },
    action: (tx: Prisma.TransactionClient) => Promise<{ status: number; body: T }>,
  ): Promise<IdempotentResult<T>> {
    const requestHash = sha256(
      canonicalJson({ method: input.method, route: input.route, payload: input.payload }),
    );
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${input.userId}:${input.key}`}))`;
      const existing = await tx.idempotencyRecord.findUnique({
        where: { userId_key: { userId: input.userId, key: input.key } },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new AppError(
            'IDEMPOTENCY_CONFLICT',
            'Cette clé d’idempotence a déjà été utilisée pour une autre requête.',
          );
        }
        return {
          status: existing.responseStatus,
          body: existing.responseBody as T,
          replayed: true,
        };
      }
      const result = await action(tx);
      await tx.idempotencyRecord.create({
        data: {
          userId: input.userId,
          key: input.key,
          method: input.method,
          route: input.route,
          requestHash,
          responseStatus: result.status,
          responseBody: result.body as Prisma.InputJsonValue,
          expiresAt: new Date(Date.now() + RETENTION_DAYS * 86_400_000),
        },
      });
      return { ...result, replayed: false };
    });
  }
}
