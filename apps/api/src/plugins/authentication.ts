// Authentification de chaque requête protégée : jeton d'accès (cookie httpOnly) + session
// révocable rechargée en base + contrôle CSRF sur les méthodes non sûres.
import jwt from '@fastify/jwt';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { AppError, unauthenticated } from '../lib/errors.js';
import { safeEqual } from '../lib/hash.js';
import { ACCESS_COOKIE } from '../modules/auth/auth.cookies.js';
import type { AuthService } from '../modules/auth/auth.service.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
export const CSRF_HEADER = 'x-csrf-token';

async function authenticationPlugin(app: FastifyInstance, opts: { authService: AuthService }) {
  await app.register(jwt, {
    secret: app.config.JWT_ACCESS_SECRET,
    cookie: { cookieName: ACCESS_COOKIE, signed: false },
    sign: { expiresIn: app.config.JWT_ACCESS_TTL_SECONDS },
  });

  app.decorateRequest('auth', null);
  app.decorateRequest('access', null);

  app.decorate('authenticate', async (request: FastifyRequest) => {
    let payload: { sub: string; sid: string };
    try {
      payload = await request.jwtVerify({ onlyCookie: true });
    } catch {
      throw unauthenticated('Session expirée ou absente. Veuillez vous reconnecter.');
    }
    const user = await opts.authService.resolveAuthUser(payload.sub, payload.sid);
    if (!user) throw unauthenticated('Session expirée ou révoquée. Veuillez vous reconnecter.');

    if (UNSAFE_METHODS.has(request.method) && request.routeOptions.config.csrf !== false) {
      const header = request.headers[CSRF_HEADER];
      const expected = opts.authService.csrfTokenFor(user.familyId);
      if (typeof header !== 'string' || !safeEqual(header, expected)) {
        throw new AppError('CSRF_INVALID', 'Jeton de sécurité invalide. Rechargez la page.');
      }
    }
    request.auth = user;
  });
}

export default fp(authenticationPlugin, { name: 'cecaw-authentication' });
