// Contrôleur auth : traduction HTTP <-> service. Aucune règle métier ici.
import type { LoginRequest } from '@cecaw/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { unauthenticated } from '../../lib/errors.js';
import { REFRESH_COOKIE, clearAuthCookies, setAuthCookies } from './auth.cookies.js';
import type { AuthService, IssuedSession, RequestMeta } from './auth.service.js';

function metaOf(request: FastifyRequest, deviceId?: string | null): RequestMeta {
  return { requestId: request.id, ipAddress: request.ip ?? null, deviceId: deviceId ?? null };
}

export class AuthController {
  constructor(private readonly service: AuthService) {}

  private async open(request: FastifyRequest, reply: FastifyReply, issued: IssuedSession) {
    const ttl = request.server.config.JWT_ACCESS_TTL_SECONDS;
    const accessToken = await reply.jwtSign({ sub: issued.userId, sid: issued.sessionId });
    setAuthCookies(reply, request.server.config, accessToken, issued.refreshToken);
    const user = await this.service.resolveAuthUser(issued.userId, issued.sessionId);
    if (!user) throw unauthenticated();
    return this.service.describeSession(user, new Date(Date.now() + ttl * 1000));
  }

  login = async (request: FastifyRequest<{ Body: LoginRequest }>, reply: FastifyReply) => {
    const { identifier, password, deviceId } = request.body;
    const issued = await this.service.login(identifier, password, metaOf(request, deviceId));
    return this.open(request, reply, issued);
  };

  refresh = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const issued = await this.service.refresh(request.cookies[REFRESH_COOKIE], metaOf(request));
      return await this.open(request, reply, issued);
    } catch (error) {
      clearAuthCookies(reply, request.server.config);
      throw error;
    }
  };

  logout = async (request: FastifyRequest, reply: FastifyReply) => {
    if (request.auth) await this.service.logout(request.auth, metaOf(request));
    clearAuthCookies(reply, request.server.config);
    return reply.code(204).send();
  };

  me = async (request: FastifyRequest) => {
    if (!request.auth) throw unauthenticated();
    const exp = (request.user as { exp?: number } | undefined)?.exp;
    return this.service.describeSession(request.auth, new Date((exp ?? Date.now() / 1000) * 1000));
  };
}
