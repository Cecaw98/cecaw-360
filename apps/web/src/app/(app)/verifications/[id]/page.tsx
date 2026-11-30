'use client';

import {
  ApiClientError,
  CONCLUSION_LABELS,
  type ComparisonRowView,
  DISCREPANCY_KIND_LABELS,
  MISSION_STATUS_LABELS,
  SEVERITIES,
  SEVERITY_LABELS,
  type Severity,
  formatDateTimeDouala,
  needsQualification,
} from '@cecaw/shared';
import { ArrowLeft, ShieldCheck, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { use, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Select, Textarea } from '@/components/ui/form-controls';
import { Label } from '@/components/ui/label';
import { ErrorState, Loading } from '@/components/ui/states';
import { CreateActionDialog } from '@/features/actions/create-action-dialog';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
import {
  KIND_TONE,
  OVERALL_LABELS,
  OVERALL_TONE,
  SEVERITY_TONE,
  useQualifyDiscrepancy,
  useVerification,
} from '@/features/verifications/api';

export default function VerificationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const cv = useVerification(id);
  const qualify = useQualifyDiscrepancy(id);
  const [editing, setEditing] = useState<ComparisonRowView | null>(null);
  const [severity, setSeverity] = useState<Severity>('MEDIUM');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [corrective, setCorrective] = useState<ComparisonRowView | null>(null);
  const { data: session } = useSession();
  const canAct = can(session?.user.permissions ?? [], 'action', 'create', 'AGENCY');

  if (cv.isPending) return <Loading />;
  if (cv.isError) return <ErrorState error={cv.error} />;
  const v = cv.data;
  const canQualify = v.allowedActions.includes('qualify');
  const sections = [...new Set(v.comparison.map((r) => r.section))];

  const open = (row: ComparisonRowView) => {
    setEditing(row);
    setSeverity(row.severity ?? 'MEDIUM');
    setComment(row.comment ?? '');
    setError(null);
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <Link
        href="/verifications"
        className="text-cecaw-blue-700 inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" aria-hidden /> Contre-vérifications
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-cecaw-gray-700 font-mono text-sm">{v.originalMission.reference}</p>
          <h1 className="text-cecaw-blue-900 text-2xl font-bold">
            Contre-vérification — {v.originalMission.title}
          </h1>
          <p className="text-cecaw-gray-700 text-sm">
            {v.agency.name} · agent initial : {v.originalAuthor.name} · contrôleur :{' '}
            {v.verifier.name}
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            {v.overall ? (
              <Badge tone={OVERALL_TONE[v.overall]}>{OVERALL_LABELS[v.overall]}</Badge>
            ) : (
              <Badge>Contre-visite à réaliser</Badge>
            )}
            {v.conclusion && (
              <Badge tone="info">{CONCLUSION_LABELS[v.conclusion] ?? v.conclusion}</Badge>
            )}
            {v.toQualify > 0 && <Badge tone="warning">{v.toQualify} écart(s) à qualifier</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/reports/${v.originalReportId}`}
            className="border-cecaw-gray-300 text-cecaw-blue-900 inline-flex h-9 items-center rounded-md border bg-white px-3 text-sm font-semibold"
          >
            Rapport initial
          </Link>
          {v.verificationReportId && (
            <Link
              href={`/reports/${v.verificationReportId}`}
              className="border-cecaw-gray-300 text-cecaw-blue-900 inline-flex h-9 items-center rounded-md border bg-white px-3 text-sm font-semibold"
            >
              Rapport du contrôleur
            </Link>
          )}
        </div>
      </div>

      <Card className="grid gap-3 p-4 text-sm md:grid-cols-3">
        <div>
          <p className="text-cecaw-gray-700 text-xs uppercase">Mission de contre-visite</p>
          {v.verificationMission ? (
            <Link
              href={`/missions/${v.verificationMission.id}`}
              className="text-cecaw-blue-700 font-mono text-xs"
            >
              {v.verificationMission.reference}
            </Link>
          ) : (
            '—'
          )}
          <p>{v.verificationMission ? MISSION_STATUS_LABELS[v.verificationMission.status] : ''}</p>
        </div>
        <div>
          <p className="text-cecaw-gray-700 text-xs uppercase">Réalisée (téléphone)</p>
          <p>{v.performedAt ? formatDateTimeDouala(v.performedAt) : '—'}</p>
          <p className="text-cecaw-gray-700 text-xs">
            Soumise : {v.submittedAt ? formatDateTimeDouala(v.submittedAt) : '—'}
          </p>
        </div>
        <div>
          <p className="text-cecaw-gray-700 text-xs uppercase">Rapport initial</p>
          {v.originalReportHashVerified ? (
            <p className="text-status-success inline-flex items-center gap-1">
              <ShieldCheck className="size-4" aria-hidden /> Inchangé (empreinte vérifiée)
            </p>
          ) : (
            <p className="text-status-danger inline-flex items-center gap-1">
              <ShieldAlert className="size-4" aria-hidden /> Empreinte à contrôler
            </p>
          )}
          <p className="text-cecaw-gray-500 truncate font-mono text-[10px]">
            {v.originalReportHash ?? '—'}
          </p>
        </div>
        {v.instructions && (
          <p className="text-cecaw-gray-700 md:col-span-3">Consignes : {v.instructions}</p>
        )}
      </Card>

      {v.status !== 'SUBMITTED' ? (
        <Alert tone="info">
          La comparaison sera disponible après la soumission de la contre-visite par le contrôleur,
          depuis l’application terrain.
        </Alert>
      ) : (
        <>
          {v.counts && (
            <div className="flex flex-wrap gap-2 text-sm">
              {(['CONCORDANT', 'DIVERGENT', 'INCOMPLET', 'NON_VERIFIABLE'] as const).map((k) => (
                <Badge key={k} tone={KIND_TONE[k]}>
                  {DISCREPANCY_KIND_LABELS[k]} : {v.counts?.[k] ?? 0}
                </Badge>
              ))}
            </div>
          )}
          {error && <Alert tone="danger">{error}</Alert>}
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Comparaison : constat initial, constat du contrôleur, écart
              </caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Point</th>
                  <th className="px-3 py-2">Constat initial</th>
                  <th className="px-3 py-2">Constat superviseur</th>
                  <th className="px-3 py-2">Écart</th>
                  <th className="px-3 py-2">Gravité</th>
                </tr>
              </thead>
              {sections.map((section) => (
                <tbody key={section}>
                  <tr className="bg-cecaw-blue-50">
                    <th
                      colSpan={5}
                      scope="colgroup"
                      className="text-cecaw-blue-900 px-3 py-1.5 text-left text-xs font-semibold"
                    >
                      {section}
                    </th>
                  </tr>
                  {v.comparison
                    .filter((r) => r.section === section)
                    .map((r) => (
                      <tr key={r.fieldCode} className="border-cecaw-gray-100 border-t align-top">
                        <th scope="row" className="px-3 py-2 text-left font-medium">
                          {r.label}
                        </th>
                        <td className="px-3 py-2 whitespace-pre-line">{r.originalDisplay}</td>
                        <td className="px-3 py-2 whitespace-pre-line">{r.verifiedDisplay}</td>
                        <td className="px-3 py-2">
                          {r.kind ? (
                            <Badge tone={KIND_TONE[r.kind]}>
                              {DISCREPANCY_KIND_LABELS[r.kind]}
                            </Badge>
                          ) : (
                            <span className="text-cecaw-gray-700 text-xs">
                              {r.comparable ? '—' : 'À apprécier (texte libre ou sans objet)'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {r.severity && (
                            <Badge tone={SEVERITY_TONE[r.severity]}>
                              {SEVERITY_LABELS[r.severity]}
                            </Badge>
                          )}
                          {r.comment && (
                            <p className="text-cecaw-gray-700 mt-1 text-xs">{r.comment}</p>
                          )}
                          {canQualify && needsQualification(r.kind) && (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="mt-1"
                              onClick={() => open(r)}
                            >
                              {r.severity ? 'Modifier' : 'Qualifier'}
                            </Button>
                          )}
                          {!r.severity && needsQualification(r.kind) && !canQualify && (
                            <span className="text-cecaw-gray-700 text-xs">Non qualifié</span>
                          )}
                          {r.actionId ? (
                            <Link
                              href={`/actions/${r.actionId}`}
                              className="text-cecaw-blue-700 mt-1 block text-xs underline"
                            >
                              Voir l’action corrective
                            </Link>
                          ) : (
                            canAct &&
                            needsQualification(r.kind) && (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="mt-1 ml-1"
                                onClick={() => setCorrective(r)}
                              >
                                Action corrective
                              </Button>
                            )
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              ))}
            </table>
          </Card>
          <p className="text-cecaw-gray-700 text-xs">
            Un écart est un fait à examiner, pas une qualification des personnes. Sa gravité est
            fixée par l’encadrement, jamais déduite automatiquement.
          </p>
        </>
      )}

      <ConfirmDialog
        open={!!editing}
        title={`Qualifier l’écart — ${editing?.label ?? ''}`}
        confirmLabel="Enregistrer"
        busy={qualify.isPending}
        onCancel={() => setEditing(null)}
        onConfirm={() =>
          editing &&
          qualify.mutate(
            { fieldCode: editing.fieldCode, severity, comment: comment.trim() || undefined },
            {
              onSuccess: () => setEditing(null),
              onError: (e) =>
                setError(e instanceof ApiClientError ? e.message : 'Qualification impossible.'),
            },
          )
        }
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="severity">Gravité</Label>
          <Select
            id="severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as Severity)}
          >
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {SEVERITY_LABELS[s]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="comment">Commentaire</Label>
          <Textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        <p className="text-cecaw-gray-700 text-xs">
          Une gravité élevée notifie le chef d’agence. Les constats ne sont pas modifiés.
        </p>
      </ConfirmDialog>

      {corrective && (
        <CreateActionDialog
          open
          onClose={() => setCorrective(null)}
          agencyId={v.agency.id}
          origin={{ discrepancy: { verificationId: v.id, fieldCode: corrective.fieldCode } }}
          title={`Action corrective — ${corrective.label}`}
          defaultType="CORRECTIVE"
        />
      )}
    </div>
  );
}
