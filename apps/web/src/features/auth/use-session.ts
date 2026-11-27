'use client';

import type { AppMode, AuthSession } from '@cecaw/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api, onSessionExpired } from '@/lib/api';

export const SESSION_KEY = ['session'] as const;

/** Session courante (null = non connecté). La source de vérité reste le serveur. */
export function useSession() {
  const queryClient = useQueryClient();
  useEffect(
    () => onSessionExpired(() => queryClient.setQueryData(SESSION_KEY, null)),
    [queryClient],
  );
  return useQuery<AuthSession | null>({
    queryKey: SESSION_KEY,
    queryFn: () => api.me(),
    staleTime: 60_000,
  });
}

/** Mode applicatif annoncé par l'API, connu même avant la connexion. */
export function useAppMode() {
  return useQuery<AppMode | null>({
    queryKey: ['app-mode'],
    queryFn: async () => (await api.request<{ appMode: AppMode }>('/health')).appMode,
    staleTime: Infinity,
    retry: 0,
  });
}
