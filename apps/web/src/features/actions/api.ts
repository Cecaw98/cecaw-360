'use client';

import type {
  ActionAssignee,
  ActionDetail,
  ActionStatus,
  ActionSummary,
  AlertsResponse,
  NotificationView,
  Paginated,
} from '@cecaw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BadgeTone } from '@/components/ui/badge';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';

export const ACTION_STATUS_TONE: Record<ActionStatus, BadgeTone> = {
  OPEN: 'info',
  IN_PROGRESS: 'warning',
  OVERDUE: 'danger',
  COMPLETED: 'success',
  VERIFIED: 'success',
  CLOSED: 'neutral',
};

export function useActions(q: Record<string, string | number | boolean | undefined>) {
  return useQuery({
    queryKey: ['actions', q],
    queryFn: () => api.request<Paginated<ActionSummary>>(`/actions${toQuery(q)}`),
    placeholderData: (p) => p,
  });
}

export function useAction(id: string) {
  return useQuery({
    queryKey: ['action', id],
    queryFn: () => api.request<ActionDetail>(`/actions/${id}`),
  });
}

export function useActionAssignees(agencyId: string | null) {
  return useQuery({
    queryKey: ['action-assignees', agencyId],
    enabled: !!agencyId,
    queryFn: () =>
      api.request<{ items: ActionAssignee[] }>(`/actions/assignees${toQuery({ agencyId })}`),
  });
}

function useRefresh() {
  const qc = useQueryClient();
  return (detail: ActionDetail) => {
    qc.setQueryData(['action', detail.id], detail);
    void qc.invalidateQueries({ queryKey: ['actions'] });
    void qc.invalidateQueries({ queryKey: ['alerts'] });
  };
}

export function useCreateAction() {
  const refresh = useRefresh();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { idempotencyKey: string; body: Record<string, unknown> }) =>
      api.request<ActionDetail>('/actions', {
        method: 'POST',
        idempotencyKey: input.idempotencyKey,
        body: input.body,
      }),
    onSuccess: (a) => {
      refresh(a);
      void qc.invalidateQueries({ queryKey: ['verification'] });
    },
  });
}

/** Transition (démarrer, réaliser, vérifier, rouvrir, clôturer, relancer, escalader). */
export function useActionTransition(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: { transition: string; body: Record<string, unknown> }) =>
      api.request<ActionDetail>(`/actions/${id}/${input.transition}`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: input.body,
      }),
    onSuccess: refresh,
  });
}

export function useUpdateAction(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api.request<ActionDetail>(`/actions/${id}`, { method: 'PATCH', body }),
    onSuccess: refresh,
  });
}

// --- Notifications et alertes -------------------------------------------------------------
export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      api.request<Paginated<NotificationView> & { unread: number }>('/notifications?pageSize=15'),
    refetchInterval: 60_000,
  });
}

export function useMarkNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string | 'all') =>
      api.request(id === 'all' ? '/notifications/read-all' : `/notifications/${id}/read`, {
        method: 'POST',
        body: {},
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useAlerts() {
  return useQuery({
    queryKey: ['alerts'],
    queryFn: () => api.request<AlertsResponse>('/alerts'),
  });
}
