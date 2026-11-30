'use client';

import {
  ApiClientError,
  MISSION_STATUS_LABELS,
  type MissionStatus,
  type ReportDetail,
} from '@cecaw/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileDown, Printer } from 'lucide-react';
import Link from 'next/link';
import { use, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Select, Textarea } from '@/components/ui/form-controls';
import { Label } from '@/components/ui/label';
import { ErrorState, Loading } from '@/components/ui/states';
import { ReportView, openReportPdf, useReport } from '@/features/reports/report-view';
import { OVERALL_LABELS, OVERALL_TONE } from '@/features/verifications/api';
import { CounterVerifyDialog } from '@/features/verifications/counter-verify-dialog';
import { api } from '@/lib/api';

const REVIEW_LABELS = {
  NOT_REVIEWED: 'Non relu',
  REVIEWED: 'Relu',
  COUNTER_VERIFIED: 'Contre-vérifié',
  REQUIRES_REVIEW: 'À examiner',
} as const;

export default function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const report = useReport(id);
  const qc = useQueryClient();
  const [reviewOpen, setReviewOpen] = useState(false);
  const [cvOpen, setCvOpen] = useState(false);
  const [outcome, setOutcome] = useState<'REVIEWED' | 'REQUIRES_REVIEW'>('REVIEWED');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const review = useMutation({
    mutationFn: () =>
      api.request<ReportDetail>(`/reports/${id}/review`, {
        method: 'POST',
        body: { outcome, ...(comment ? { comment } : {}) },
      }),
    onSuccess: (r) => {
      qc.setQueryData(['report', id], r);
      void qc.invalidateQueries({ queryKey: ['mission', r.mission.id] });
      setReviewOpen(false);
    },
    onError: (e) => setError(e instanceof ApiClientError ? e.message : 'Relecture impossible.'),
  });

  if (report.isPending) return <Loading />;
  if (report.isError) return <ErrorState error={report.error} />;
  const r = report.data;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 print:max-w-none">
      <Link
        href={`/missions/${r.mission.id}`}
        className="text-cecaw-blue-700 inline-flex items-center gap-1 text-sm print:hidden"
      >
        <ArrowLeft className="size-4" aria-hidden /> Retour à la mission
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-cecaw-gray-700 font-mono text-sm">{r.mission.reference}</p>
          <h1 className="text-cecaw-blue-900 text-2xl font-bold">
            Compte rendu — {r.mission.targetLabel}
          </h1>
          <p className="text-cecaw-gray-700 text-sm">
            {r.author.name} ({r.author.employeeCode}) · {r.mission.agency.name} · mission{' '}
            {MISSION_STATUS_LABELS[r.mission.status as MissionStatus]?.toLowerCase()}
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            <Badge tone={r.status === 'SUBMITTED' ? 'success' : 'neutral'}>
              {r.status === 'SUBMITTED' ? 'Soumis — figé' : 'Brouillon'}
            </Badge>
            <Badge
              tone={
                r.review.status === 'REVIEWED'
                  ? 'success'
                  : r.review.status === 'REQUIRES_REVIEW'
                    ? 'danger'
                    : 'neutral'
              }
            >
              {REVIEW_LABELS[r.review.status]}
            </Badge>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {r.allowedActions.includes('review') && (
            <Button size="sm" onClick={() => setReviewOpen(true)}>
              Relire le rapport
            </Button>
          )}
          {r.allowedActions.includes('counter_verify') && (
            <Button size="sm" variant="secondary" onClick={() => setCvOpen(true)}>
              Contre-vérifier
            </Button>
          )}
          {r.allowedActions.includes('pdf') && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void openReportPdf(r.id).catch((e: Error) => setError(e.message))}
            >
              <FileDown className="size-4" aria-hidden /> PDF
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden /> Imprimer
          </Button>
        </div>
      </div>
      {r.review.reason && <Alert tone="info">Relecture : {r.review.reason}</Alert>}
      {r.counterVerifications.length > 0 && (
        <Alert tone="info">
          <span className="font-semibold">
            {r.isCounterVerification
              ? 'Rapport d’une contre-visite indépendante.'
              : 'Contre-vérification(s) de ce rapport :'}
          </span>{' '}
          {r.counterVerifications.map((c) => (
            <Link
              key={c.id}
              href={`/verifications/${c.id}`}
              className="text-cecaw-blue-700 mr-2 inline-flex items-center gap-1 underline print:hidden"
            >
              {r.isCounterVerification ? 'Voir la comparaison' : 'Comparaison'}
              <Badge tone={c.overall ? OVERALL_TONE[c.overall] : 'neutral'}>
                {c.overall ? OVERALL_LABELS[c.overall] : 'À réaliser'}
              </Badge>
            </Link>
          ))}
        </Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
      <ReportView report={r} />

      {r.allowedActions.includes('counter_verify') && (
        <CounterVerifyDialog
          reportId={r.id}
          missionReference={r.mission.reference}
          open={cvOpen}
          onClose={() => setCvOpen(false)}
        />
      )}

      <ConfirmDialog
        open={reviewOpen}
        title={`Relecture — ${r.mission.reference}`}
        confirmLabel="Enregistrer la relecture"
        busy={review.isPending}
        onCancel={() => setReviewOpen(false)}
        onConfirm={() => review.mutate()}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="outcome">Conclusion</Label>
          <Select
            id="outcome"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value as typeof outcome)}
          >
            <option value="REVIEWED">Relu, conforme</option>
            <option value="REQUIRES_REVIEW">À examiner</option>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="comment">Commentaire</Label>
          <Textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        <p className="text-cecaw-gray-700 text-xs">
          Le constat de l’agent n’est jamais modifié. Pour les types à relecture obligatoire, la
          mission est clôturée (D-014).
        </p>
      </ConfirmDialog>
    </div>
  );
}
