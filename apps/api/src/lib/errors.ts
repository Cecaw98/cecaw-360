// Erreurs métier structurées : { code, message, requestId, details? } (§8).
// Les messages sont destinés à l'utilisateur, en français (règle 15).
import type { ApiErrorCode } from '@cecaw/shared';

const STATUS: Record<ApiErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  ILLEGAL_TRANSITION: 409,
  IDEMPOTENCY_CONFLICT: 422,
  BUSINESS_RULE: 422,
  RATE_LIMITED: 429,
  CSRF_INVALID: 403,
  INTERNAL_ERROR: 500,
};

export class AppError extends Error {
  readonly statusCode: number;

  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = STATUS[code];
  }
}

export const unauthenticated = (message = 'Authentification requise.') =>
  new AppError('UNAUTHENTICATED', message);

export const forbidden = (message = "Vous n'avez pas les droits nécessaires pour cette action.") =>
  new AppError('FORBIDDEN', message);

/**
 * Objet absent OU hors périmètre : même réponse 404, pour ne pas révéler l'existence
 * d'un objet d'une autre agence.
 */
export const notFound = (message = 'Élément introuvable ou hors de votre périmètre.') =>
  new AppError('NOT_FOUND', message);
