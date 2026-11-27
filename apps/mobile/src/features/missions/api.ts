import type { MissionDetail, MissionSummary, Paginated } from '@cecaw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';

function toQuery(params: Record<string, string | number | string[] | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => q.append(k, x));
    else q.append(k, String(v));
  }
  return `?${q.toString()}`;
}

export function useMyMissions(params: Record<string, string | number | string[] | undefined>) {
  return useQuery({
    queryKey: ['my-missions', params],
    queryFn: () =>
      api.request<Paginated<MissionSummary>>(`/missions${toQuery({ pageSize: 50, ...params })}`),
  });
}

export function useMission(id: string) {
  return useQuery({
    queryKey: ['mission', id],
    queryFn: () => api.request<MissionDetail>(`/missions/${id}`),
  });
}

export function useAcceptMission(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.request<MissionDetail>(`/missions/${id}/accept`, { method: 'POST', body: {} }),
    onSuccess: (m) => {
      qc.setQueryData(['mission', id], m);
      void qc.invalidateQueries({ queryKey: ['my-missions'] });
    },
  });
}

export interface ClientCard {
  id: string;
  displayName: string;
  phone: string | null;
  locations: {
    id: string;
    locationType: string;
    addressText: string | null;
    verificationStatus: string;
  }[];
}

/** Fiche minimale de la cible (client ou prospect), si l'agent y a accès. */
export function useTarget(type: string | undefined, id: string | undefined) {
  return useQuery({
    queryKey: ['target', type, id],
    enabled: !!type && !!id && (type === 'CLIENT' || type === 'PROSPECT'),
    retry: 0,
    queryFn: () =>
      api.request<ClientCard & Record<string, unknown>>(
        `/${type === 'CLIENT' ? 'clients' : 'prospects'}/${id}`,
      ),
  });
}
