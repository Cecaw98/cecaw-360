'use client';

import type {
  CoverageResponse,
  DebtorListResponse,
  Paginated,
  PromiseStatus,
  PromiseView,
  RateValue,
} from '@cecaw/shared';
import { KPI_STATUS_LABELS } from '@cecaw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BadgeTone } from '@/components/ui/badge';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';

type Query = Record<string, string | number | undefined>;

export function useCoverage(q: Query) {
  return useQuery({
    queryKey: ['coverage', q],
    queryFn: () => api.request<CoverageResponse>(`/recovery/coverage${toQuery(q)}`),
    placeholderData: (p) => p,
  });
}

export function useDebtors(q: Query) {
  return useQuery({
    queryKey: ['debtors', q],
    queryFn: () => api.request<DebtorListResponse>(`/recovery/debtors${toQuery(q)}`),
    placeholderData: (p) => p,
  });
}

export function usePromises(q: Query) {
  return useQuery({
    queryKey: ['promises', q],
    queryFn: () => api.request<Paginated<PromiseView>>(`/recovery/promises${toQuery(q)}`),
    placeholderData: (p) => p,
  });
}

export function useVerifyPromise(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api.request<PromiseView>(`/recovery/promises/${id}/verify`, { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['promises'] });
      void qc.invalidateQueries({ queryKey: ['debtors'] });
    },
  });
}

/** Valeur d'un taux : jamais de 0 de remplacement (règle 8). */
export function formatRate(r: RateValue): string {
  if (r.state === 'OK' && r.value !== null) return `${r.value.toLocaleString('fr-FR')} %`;
  return r.state === 'NON_CALCULABLE'
    ? KPI_STATUS_LABELS.NON_CALCULABLE
    : KPI_STATUS_LABELS.DONNEES_NON_DISPONIBLES;
}

export const formatCount = (n: number | null) =>
  n === null ? KPI_STATUS_LABELS.DONNEES_NON_DISPONIBLES : n.toLocaleString('fr-FR');

export const formatMoney = (v: string) => `${Number(v).toLocaleString('fr-FR')} FCFA`;

export const PROMISE_TONE: Record<PromiseStatus, BadgeTone> = {
  RECORDED: 'info',
  DUE: 'warning',
  PENDING_VERIFICATION: 'danger',
  HONORED: 'success',
  PARTIALLY_HONORED: 'warning',
  NOT_HONORED: 'neutral',
  DISPUTED: 'neutral',
};
