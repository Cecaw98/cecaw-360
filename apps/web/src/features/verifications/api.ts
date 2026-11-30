'use client';

import type {
  DiscrepancyKind,
  EligibleVerifier,
  Paginated,
  Severity,
  VerificationDetail,
  VerificationSummary,
} from '@cecaw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BadgeTone } from '@/components/ui/badge';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';

export const KIND_TONE: Record<DiscrepancyKind, BadgeTone> = {
  CONCORDANT: 'success',
  DIVERGENT: 'danger',
  NON_VERIFIABLE: 'neutral',
  INCOMPLET: 'warning',
};

export const SEVERITY_TONE: Record<Severity, BadgeTone> = {
  LOW: 'info',
  MEDIUM: 'warning',
  HIGH: 'danger',
};

export const OVERALL_LABELS = {
  CONCORDANT: 'Concordante',
  DIVERGENT: 'Divergente',
  NON_VERIFIABLE: 'Non vérifiable',
} as const;
export const OVERALL_TONE: Record<keyof typeof OVERALL_LABELS, BadgeTone> = {
  CONCORDANT: 'success',
  DIVERGENT: 'danger',
  NON_VERIFIABLE: 'neutral',
};

export function useVerifications(q: {
  status?: string;
  overall?: string;
  originalReportId?: string;
  page: number;
}) {
  return useQuery({
    queryKey: ['verifications', q],
    queryFn: () =>
      api.request<Paginated<VerificationSummary>>(
        `/verifications${toQuery({ ...q, pageSize: 25 })}`,
      ),
    placeholderData: (p) => p,
  });
}

export function useVerification(id: string) {
  return useQuery({
    queryKey: ['verification', id],
    queryFn: () => api.request<VerificationDetail>(`/verifications/${id}/compare`),
  });
}

export function useEligibleVerifiers(reportId: string | null) {
  return useQuery({
    queryKey: ['eligible-verifiers', reportId],
    enabled: !!reportId,
    queryFn: () =>
      api.request<{ items: EligibleVerifier[] }>(
        `/verifications/eligible-verifiers${toQuery({ reportId })}`,
      ),
  });
}

export function useCreateVerification(reportId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      idempotencyKey: string;
      body: {
        originalReportId: string;
        assignedToId: string;
        scheduledStartAt: string;
        scheduledEndAt: string;
        instructions?: string;
      };
    }) =>
      api.request<VerificationDetail>('/verifications', {
        method: 'POST',
        idempotencyKey: input.idempotencyKey,
        body: input.body,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['report', reportId] });
      void qc.invalidateQueries({ queryKey: ['verifications'] });
    },
  });
}

export function useQualifyDiscrepancy(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { fieldCode: string; severity: Severity; comment?: string }) =>
      api.request<VerificationDetail>(
        `/verifications/${id}/discrepancies/${encodeURIComponent(input.fieldCode)}`,
        {
          method: 'PATCH',
          body: { severity: input.severity, ...(input.comment ? { comment: input.comment } : {}) },
        },
      ),
    onSuccess: (detail) => {
      qc.setQueryData(['verification', id], detail);
      void qc.invalidateQueries({ queryKey: ['verifications'] });
    },
  });
}
