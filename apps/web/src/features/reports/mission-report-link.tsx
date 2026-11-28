'use client';

import {
  COHERENCE_LABELS,
  type GpsCoherenceStatus,
  type Paginated,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import Link from 'next/link';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { COHERENCE_TONE } from './report-view';

/** Lien vers le compte rendu d'une mission, s'il existe et si l'utilisateur peut le lire. */
export function MissionReportLink({ missionId }: { missionId: string }) {
  const reports = useQuery({
    queryKey: ['mission-reports', missionId],
    retry: 0,
    queryFn: () =>
      api.request<
        Paginated<{
          id: string;
          status: string;
          coherence: GpsCoherenceStatus | null;
          submittedAtServer: string | null;
          author: string;
        }>
      >(`/reports?missionId=${missionId}`),
  });
  const report = reports.data?.items[0];
  if (!report) return null;
  return (
    <Alert tone="info">
      <div className="flex flex-wrap items-center gap-2">
        <FileText className="size-4" aria-hidden />
        <Link href={`/reports/${report.id}`} className="font-semibold underline">
          {report.status === 'SUBMITTED'
            ? 'Consulter le compte rendu'
            : 'Compte rendu en cours de saisie'}
        </Link>
        <span>
          — {report.author}
          {report.submittedAtServer &&
            `, reçu le ${formatDateTimeDouala(report.submittedAtServer)}`}
        </span>
        {report.coherence && (
          <Badge tone={COHERENCE_TONE[report.coherence]}>
            {COHERENCE_LABELS[report.coherence]}
          </Badge>
        )}
      </div>
    </Alert>
  );
}
