import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient } from './api-client';

const session = {
  user: { id: '00000000-0000-4000-8000-000000000001' },
  accessTokenExpiresAt: new Date().toISOString(),
  csrfToken: 'csrf-1',
  appMode: 'DEMO',
};

function json(status: number, body: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Client API', () => {
  it('envoie les cookies et le jeton CSRF reçu à la connexion', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(200, session))
      .mockResolvedValueOnce(json(204, undefined));
    const api = createApiClient({ baseUrl: 'http://api', fetchImpl });
    await api.login('AGT-001', 'secret');
    await api.request('/auth/logout', { method: 'POST' });
    const [, init] = fetchImpl.mock.calls[1]!;
    expect(init?.credentials).toBe('include');
    expect((init?.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-1');
  });

  it('renouvelle la session une fois sur 401 puis rejoue la requête', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHENTICATED', message: 'x' }))
      .mockResolvedValueOnce(json(200, { ...session, csrfToken: 'csrf-2' }))
      .mockResolvedValueOnce(json(200, { items: [] }));
    const api = createApiClient({ baseUrl: 'http://api', fetchImpl });
    await expect(api.request('/agencies')).resolves.toEqual({ items: [] });
    expect(fetchImpl.mock.calls[1]![0]).toBe('http://api/api/v1/auth/refresh');
  });

  it('signale la fin de session si le renouvellement échoue', async () => {
    const onSessionExpired = vi.fn();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHENTICATED', message: 'Session expirée.' }))
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHENTICATED', message: 'Session expirée.' }));
    const api = createApiClient({ baseUrl: 'http://api', fetchImpl, onSessionExpired });
    await expect(api.request('/agencies')).rejects.toBeInstanceOf(ApiClientError);
    expect(onSessionExpired).toHaveBeenCalledOnce();
  });

  it('traduit une panne réseau en message français explicite', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));
    const api = createApiClient({ baseUrl: 'http://api', fetchImpl });
    await expect(api.request('/agencies')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: expect.stringContaining('Serveur injoignable'),
    });
  });
});
