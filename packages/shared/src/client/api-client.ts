// Client HTTP commun au web et au mobile.
// - Cookies de session httpOnly (credentials: 'include') : aucun jeton n'est lisible ici.
// - Jeton CSRF conservé en mémoire uniquement, renvoyé sur les requêtes non sûres.
// - 401 : une tentative unique de renouvellement de session, puis signalement à l'application.
import { API_PREFIX } from '../constants/index';
import type { AuthSession } from '../schemas/auth';

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface ApiClientOptions {
  baseUrl: string;
  /** Appelé quand la session ne peut pas être renouvelée (reconnexion requise). */
  onSessionExpired?: () => void;
  fetchImpl?: typeof fetch;
}

const NO_REFRESH = ['/auth/login', '/auth/refresh', '/auth/logout'];

export function createApiClient(options: ApiClientOptions) {
  const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  let csrfToken: string | null = null;
  let refreshing: Promise<AuthSession | null> | null = null;

  async function send(path: string, opts: RequestOptions): Promise<Response> {
    const method = opts.method ?? 'GET';
    const headers: Record<string, string> = {};
    const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData;
    // FormData (photos) : le navigateur pose lui-même l'en-tête multipart avec sa frontière.
    if (opts.body !== undefined && !isForm) headers['content-type'] = 'application/json';
    if (method !== 'GET' && csrfToken) headers['x-csrf-token'] = csrfToken;
    if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;
    try {
      return await fetchImpl(`${options.baseUrl}${API_PREFIX}${path}`, {
        method,
        headers,
        credentials: 'include',
        body:
          opts.body === undefined
            ? undefined
            : isForm
              ? (opts.body as FormData)
              : JSON.stringify(opts.body),
        signal: opts.signal,
      });
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') throw error;
      throw new ApiClientError(
        0,
        'NETWORK_ERROR',
        'Serveur injoignable. Vérifiez votre connexion puis réessayez.',
      );
    }
  }

  async function parse<T>(res: Response): Promise<T> {
    if (res.status === 204) return undefined as T;
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const err = (data ?? {}) as {
        code?: string;
        message?: string;
        requestId?: string;
        details?: unknown;
      };
      throw new ApiClientError(
        res.status,
        err.code ?? 'INTERNAL_ERROR',
        err.message ?? 'Une erreur est survenue.',
        err.requestId,
        err.details,
      );
    }
    return data as T;
  }

  function remember(session: AuthSession): AuthSession {
    csrfToken = session.csrfToken;
    return session;
  }

  async function refresh(): Promise<AuthSession | null> {
    refreshing ??= send('/auth/refresh', { method: 'POST' })
      .then(async (res) => (res.ok ? remember(await parse<AuthSession>(res)) : null))
      .catch(() => null)
      .finally(() => {
        refreshing = null;
      });
    return refreshing;
  }

  async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    let res = await send(path, opts);
    if (res.status === 401 && !NO_REFRESH.some((p) => path.startsWith(p))) {
      const renewed = await refresh();
      if (renewed) {
        res = await send(path, opts);
      } else {
        csrfToken = null;
        options.onSessionExpired?.();
      }
    }
    return parse<T>(res);
  }

  return {
    request,
    refresh,
    async login(identifier: string, password: string, deviceId?: string) {
      const session = await request<AuthSession>('/auth/login', {
        method: 'POST',
        body: { identifier, password, ...(deviceId ? { deviceId } : {}) },
      });
      return remember(session);
    },
    /** Session courante ; null si l'utilisateur n'est pas (ou plus) connecté. */
    async me(): Promise<AuthSession | null> {
      try {
        return remember(await request<AuthSession>('/auth/me'));
      } catch (error) {
        if (error instanceof ApiClientError && error.status === 401) return null;
        throw error;
      }
    },
    async logout() {
      try {
        await request<void>('/auth/logout', { method: 'POST' });
      } finally {
        csrfToken = null;
      }
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
