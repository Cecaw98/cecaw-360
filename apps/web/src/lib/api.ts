'use client';

import { createApiClient } from '@cecaw/shared';

type Listener = () => void;
const expiredListeners = new Set<Listener>();

/** Client API unique de l'application web (cookies httpOnly, CSRF en mémoire). */
export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000',
  onSessionExpired: () => expiredListeners.forEach((l) => l()),
});

export function onSessionExpired(listener: Listener): () => void {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
}
