'use client';

import {
  COHERENCE_LABELS,
  GPS_COHERENCE_STATUSES,
  type GpsCoherenceStatus,
  type Paginated,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { toQuery } from '@/features/missions/api';
import { COHERENCE_TONE } from '@/features/reports/report-view';
import { api } from '@/lib/api';

interface ReportRow {
  id: string;
  status: 'DRAFT' | 'SUBMITTED';
  mission: { id: string; reference: string; title: string; agency: string };
  author: string;
  coherence: GpsCoherenceStatus | null;
  review: string;
  recordedAtDevice: string | null;
  submittedAtServer: string | null;
  offline: boolean;
}

const REVIEW_LABELS: Record<string, string> = {
  NOT_REVIEWED: 'Non relu',
  REVIEWED: 'Relu',
  COUNTER_VERIFIED: 'Contre-vérifié',
  REQUIRES_REVIEW: 'À examiner',
};

export default function ReportsPage() {
  const [coherence, setCoherence] = useState('');
  const [review, setReview] = useState('');
  const [page, setPage] = useState(1);
  const reports = useQuery({
    queryKey: ['reports', coherence, review, page],
    queryFn: () =>
      api.request<Paginated<ReportRow>>(
        `/reports${toQuery({ coherence, review, status: 'SUBMITTED', page, pageSize: 25 })}`,
      ),
    placeholderData: (p) => p,
  });

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title="Rapports"
        description="Comptes rendus soumis (figés) de votre périmètre, avec leur cohérence GPS et temporelle."
      />
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Select
          aria-label="Cohérence"
          value={coherence}
          onChange={(e) => {
            setCoherence(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Toutes cohérences</option>
          {GPS_COHERENCE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {COHERENCE_LABELS[s]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Relecture"
          value={review}
          onChange={(e) => {
            setReview(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Toutes relectures</option>
          {Object.entries(REVIEW_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </Card>
      {reports.isPending ? (
        <Loading />
      ) : reports.isError ? (
        <ErrorState error={reports.error} />
      ) : reports.data.items.length === 0 ? (
        <EmptyState>Aucun rapport ne correspond.</EmptyState>
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Rapports</caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Mission</th>
                  <th className="px-3 py-2">Agent</th>
                  <th className="px-3 py-2">Saisi (téléphone)</th>
                  <th className="px-3 py-2">Reçu (serveur)</th>
                  <th className="px-3 py-2">Cohérence</th>
                  <th className="px-3 py-2">Relecture</th>
                </tr>
              </thead>
              <tbody>
                {reports.data.items.map((r) => (
                  <tr key={r.id} className="border-cecaw-gray-100 border-t">
                    <td className="px-3 py-2">
                      <Link
                        href={`/reports/${r.id}`}
                        className="text-cecaw-blue-700 font-mono text-xs"
                      >
                        {r.mission.reference}
                      </Link>
                      <div className="text-xs">{r.mission.title}</div>
                    </td>
                    <td className="px-3 py-2">{r.author}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {r.recordedAtDevice ? formatDateTimeDouala(r.recordedAtDevice) : '—'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {r.submittedAtServer ? formatDateTimeDouala(r.submittedAtServer) : '—'}
                      {r.offline && (
                        <Badge tone="info" className="ml-1">
                          hors ligne
                        </Badge>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {r.coherence && (
                        <Badge tone={COHERENCE_TONE[r.coherence]}>
                          {COHERENCE_LABELS[r.coherence]}
                        </Badge>
                      )}
                    </td>
                    <td className="px-3 py-2">{REVIEW_LABELS[r.review] ?? r.review}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pagination
            page={reports.data.page}
            pageSize={reports.data.pageSize}
            total={reports.data.total}
            onPage={setPage}
          />
        </>
      )}
    </div>
  );
}
