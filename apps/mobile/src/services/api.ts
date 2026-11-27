import { createApiClient } from '@cecaw/shared';

type Listener = () => void;
const expiredListeners = new Set<Listener>();

/** Client API unique de la PWA (cookies httpOnly ; aucun jeton stocké sur le terminal). */
export const api = createApiClient({
  baseUrl: import.meta.env.VITE_API_URL,
  onSessionExpired: () => expiredListeners.forEach((l) => l()),
});

export function onSessionExpired(listener: Listener): () => void {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}
