import {
  type MissionDetail,
  type MissionSummary,
  type Paginated,
  grantedScope,
} from '@cecaw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/use-session';
import { cachedRequest } from '@/offline/runtime';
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

/** Hors connexion, les dernières données connues sont servies depuis le cache chiffré (D-016). */
export type Offline<T> = T & { __offlineSince?: number };

/**
 * Missions à réaliser par l'utilisateur. L'encadrement lit toutes les missions de son agence :
 * sur le terrain, il ne voit que celles qui lui sont affectées (ex. contre-vérifications).
 * Un agent garde sa portée OWN (missions affectées ou déclarées par lui).
 */
export function useMyMissions(params: Record<string, string | number | string[] | undefined>) {
  const session = useSession();
  const user = session.data?.user;
  const agencyWide = !!user && grantedScope(user.permissions, 'mission', 'read') === 'AGENCY';
  const full = { pageSize: 50, ...params, ...(agencyWide ? { agentId: user.id } : {}) };
  const path = `/missions${toQuery(full)}`;
  return useQuery({
    queryKey: ['my-missions', full],
    enabled: !!user,
    queryFn: () => cachedRequest<Paginated<MissionSummary>>(`missions:${path}`, path),
  });
}

export function useMission(id: string) {
  return useQuery({
    queryKey: ['mission', id],
    queryFn: () => cachedRequest<MissionDetail>(`mission:${id}`, `/missions/${id}`),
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
    queryFn: () => {
      const path = `/${type === 'CLIENT' ? 'clients' : 'prospects'}/${id}`;
      return cachedRequest<ClientCard & Record<string, unknown>>(`target:${id}`, path);
    },
  });
}
