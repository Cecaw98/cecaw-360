// Sérialisation des requêtes dans les journaux techniques (règle 12) : le chemin est conservé,
// la chaîne de requête jamais. Elle peut contenir un texte recherché (nom, téléphone, D-028)
// ou un filtre nominatif.
import type { FastifyRequest } from 'fastify';

export function pathWithoutQuery(url: string): string {
  const i = url.indexOf('?');
  return i === -1 ? url : `${url.slice(0, i)}?[masqué]`;
}

export function serializeRequestForLog(request: FastifyRequest) {
  return {
    method: request.method,
    url: pathWithoutQuery(request.url),
    hostname: request.hostname,
    remoteAddress: request.ip,
  };
}
