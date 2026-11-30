import type { ActionDetail, ActionSummary, Paginated } from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import { cachedRequest } from '@/offline/runtime';

/** Actions dont l'utilisateur est responsable ; servies depuis le cache chiffré hors connexion. */
export function useMyActions(open: boolean) {
  const path = `/actions?mine=true&open=${open}&sort=${open ? 'dueAt:asc' : 'createdAt:desc'}&pageSize=50`;
  return useQuery({
    queryKey: ['my-actions', open],
    queryFn: () => cachedRequest<Paginated<ActionSummary>>(`actions:${path}`, path),
  });
}

export function useAction(id: string) {
  return useQuery({
    queryKey: ['action', id],
    queryFn: () => cachedRequest<ActionDetail>(`action:${id}`, `/actions/${id}`),
  });
}
