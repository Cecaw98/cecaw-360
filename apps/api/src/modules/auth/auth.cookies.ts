// Cookies d'authentification (D-008) : httpOnly, SameSite=Strict, Secure en HTTPS.
// Aucun jeton n'est accessible au JavaScript des applications (pas de localStorage).
import { API_PREFIX } from '@cecaw/shared';
import type { FastifyReply } from 'fastify';
import type { AppConfig } from '../../config/env.js';

export const ACCESS_COOKIE = 'cecaw_at';
export const REFRESH_COOKIE = 'cecaw_rt';
export const REFRESH_COOKIE_PATH = `${API_PREFIX}/auth`;

export function setAuthCookies(
  reply: FastifyReply,
  config: AppConfig,
  accessToken: string,
  refreshToken: string,
): void {
  const base = { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure } as const;
  reply.setCookie(ACCESS_COOKIE, accessToken, {
    ...base,
    path: '/',
    maxAge: config.JWT_ACCESS_TTL_SECONDS,
  });
  reply.setCookie(REFRESH_COOKIE, refreshToken, {
    ...base,
    path: REFRESH_COOKIE_PATH,
    maxAge: config.REFRESH_TTL_SECONDS,
  });
}

export function clearAuthCookies(reply: FastifyReply, config: AppConfig): void {
  const base = { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure } as const;
  reply.clearCookie(ACCESS_COOKIE, { ...base, path: '/' });
  reply.clearCookie(REFRESH_COOKIE, { ...base, path: REFRESH_COOKIE_PATH });
}
