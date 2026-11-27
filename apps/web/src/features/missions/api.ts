'use client';

import type { DuplicateWarning, MissionDetail, MissionSummary, Paginated } from '@cecaw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface MissionTypeItem {
  id: string;
  code: string;
  name: string;
  domain: string;
  requiresGps: boolean;
  requiresPhoto: boolean;
  requiresSupervisorReview: boolean;
  spontaneousAllowed: boolean;
}

export interface CalendarResponse {
  from: string;
  to: string;
  totals: Record<'total' | 'planned' | 'done' | 'postponed' | 'cancelled' | 'late', number>;
  days: ({ date: string } & CalendarResponse['totals'])[];
  refreshedAt: string;
}

/** Construit une chaîne de requête en ignorant les valeurs vides ; les tableaux sont répétés. */
export function toQuery(
  params: Record<string, string | number | boolean | string[] | undefined | null>,
) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => q.append(k, x));
    else q.append(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

export function useMissionTypes() {
  return useQuery({
    queryKey: ['mission-types'],
    queryFn: async () => (await api.request<{ items: MissionTypeItem[] }>('/mission-types')).items,
    staleTime: 10 * 60_000,
  });
}

export function useMissions(
  params: Record<string, string | number | boolean | string[] | undefined>,
) {
  return useQuery({
    queryKey: ['missions', params],
    queryFn: () => api.request<Paginated<MissionSummary>>(`/missions${toQuery(params)}`),
    placeholderData: (prev) => prev,
  });
}

export function useMission(id: string) {
  return useQuery({
    queryKey: ['mission', id],
    queryFn: () => api.request<MissionDetail>(`/missions/${id}`),
  });
}

export function useCalendar(params: {
  from: string;
  to: string;
  agencyId?: string;
  domain?: string;
}) {
  return useQuery({
    queryKey: ['calendar', params],
    queryFn: () => api.request<CalendarResponse>(`/missions/calendar${toQuery(params)}`),
    placeholderData: (prev) => prev,
  });
}

export function useDuplicateCheck(params: {
  targetType?: string;
  targetId?: string;
  scheduledStartAt?: string;
}) {
  const enabled = !!(params.targetType && params.targetId && params.scheduledStartAt);
  return useQuery({
    queryKey: ['duplicate-check', params],
    queryFn: async () =>
      (
        await api.request<{ items: DuplicateWarning[] }>(
          `/missions/duplicate-check${toQuery(params)}`,
        )
      ).items,
    enabled,
  });
}

/** Action sur une mission : met à jour le cache du détail et invalide listes et calendrier. */
export function useMissionAction(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, body }: { action: string; body?: unknown }) =>
      action === 'update'
        ? api.request<MissionDetail>(`/missions/${id}`, { method: 'PATCH', body })
        : api.request<MissionDetail>(`/missions/${id}/${action}`, {
            method: 'POST',
            body: body ?? {},
          }),
    onSuccess: (mission) => {
      qc.setQueryData(['mission', id], mission);
      void qc.invalidateQueries({ queryKey: ['missions'] });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
    },
  });
}

export interface PersonOption {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  agencyId: string | null;
  roles: string[];
}

/** Agents affectables d'une agence (terrain et recouvrement). */
export function useAssignableAgents(agencyId: string | undefined) {
  return useQuery({
    queryKey: ['assignable-agents', agencyId],
    enabled: !!agencyId,
    queryFn: async () => {
      const [field, recovery] = await Promise.all(
        ['AGENT_TERRAIN', 'RECOUVREMENT'].map((role) =>
          api.request<Paginated<PersonOption>>(
            `/users${toQuery({ agencyId, role, pageSize: 100 })}`,
          ),
        ),
      );
      return [...field!.items, ...recovery!.items];
    },
  });
}
