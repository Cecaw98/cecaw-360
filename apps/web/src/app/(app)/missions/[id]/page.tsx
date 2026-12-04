'use client';

import {
  DOMAIN_LABELS,
  MISSION_STATUS_LABELS,
  PRIORITY_LABELS,
  type MissionDomain,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { use } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/states';
import { useMission } from '@/features/missions/api';
import { MissionFollowUp } from '@/features/actions/mission-follow-up';
import { MissionActions } from '@/features/missions/mission-actions';
import { MissionStatusBadge } from '@/features/missions/mission-status';
import { MissionReportLink } from '@/features/reports/mission-report-link';

const ACTION_LABELS: Record<string, string> = {
  plan: 'Planification',
  declare: 'Déclaration spontanée',
  assign: 'Affectation',
  reassign: 'Réaffectation',
  accept: 'Acceptation',
  start: 'Démarrage',
  submit_report: 'Soumission du rapport',
  close: 'Clôture',
  postpone: 'Report',
  reschedule: 'Reprogrammation',
  cancel: 'Annulation',
  update_schedule: 'Modification de l’horaire',
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-1.5 text-sm">
      <dt className="text-cecaw-gray-700">{label}</dt>
      <dd className="col-span-2">{children}</dd>
    </div>
  );
}

export default function MissionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const mission = useMission(id);

  if (mission.isPending) return <Loading />;
  if (mission.isError) return <ErrorState error={mission.error} />;
  const m = mission.data;
  const fmt = (v: string | null) => (v ? formatDateTimeDouala(v) : '—');

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <Link href="/missions" className="text-cecaw-blue-700 inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> Retour aux missions
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-cecaw-gray-700 font-mono text-sm">{m.reference}</p>
          <h1 className="text-cecaw-blue-900 text-2xl font-bold">{m.title}</h1>
          <div className="mt-1 flex flex-wrap gap-2">
            <MissionStatusBadge status={m.status} late={m.late} />
            {m.spontaneous && <Badge tone="info">Sortie spontanée</Badge>}
            {m.priority !== 'NORMAL' && (
              <Badge tone="warning">Priorité {PRIORITY_LABELS[m.priority].toLowerCase()}</Badge>
            )}
          </div>
        </div>
        <MissionActions mission={m} />
      </div>

      {!!m.supervisionStops?.length && <Card><CardHeader><CardTitle>Clients du collecteur {m.supervisionStops[0]?.collectorName}</CardTitle></CardHeader><CardContent><ul>{m.supervisionStops.map(s=><li key={s.clientId}>{s.name} — {s.outcome==='CHECKED'?'Contrôlé':s.outcome==='ABSENT'?'Absent lors du passage':'Non visité'} {s.visitedAt && fmt(s.visitedAt)}</li>)}</ul></CardContent></Card>}
      <MissionReportLink missionId={m.id} />
      <MissionFollowUp mission={m} />

      {m.duplicateWarnings.length > 0 && (
        <Alert tone="warning">
          <div className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div>
              <p className="font-semibold">
                Coordination : autre(s) mission(s) sur la même cible à des dates proches.
              </p>
              <ul className="mt-1 list-disc pl-5">
                {m.duplicateWarnings.map((d) => (
                  <li key={d.id}>
                    <Link href={`/missions/${d.id}`} className="underline">
                      {d.reference}
                    </Link>{' '}
                    — {fmt(d.scheduledStartAt)} — {MISSION_STATUS_LABELS[d.status]}
                    {d.assignedTo ? ` — ${d.assignedTo}` : ''}
                  </li>
                ))}
              </ul>
              {m.duplicateJustification && (
                <p className="mt-1">Justification : {m.duplicateJustification}</p>
              )}
            </div>
          </div>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Informations</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-cecaw-gray-100 divide-y">
              <Row label="Type">
                {m.missionType.name} ({DOMAIN_LABELS[m.missionType.domain as MissionDomain]})
              </Row>
              <Row label="Cible">
                {m.counterVerification ? (
                  <>
                    <Link
                      href={`/missions/${m.target.id}`}
                      className="text-cecaw-blue-700 underline"
                    >
                      {m.counterVerification.originalMissionReference}
                    </Link>{' '}
                    — {m.counterVerification.controlledTarget.label}
                    <span className="text-cecaw-gray-500 ml-2 text-xs">Mission contrôlée</span>
                    <div>
                      <Link
                        href={`/verifications/${m.counterVerification.verificationId}`}
                        className="text-cecaw-blue-700 text-xs underline"
                      >
                        Voir la contre-vérification
                      </Link>
                    </div>
                  </>
                ) : (
                  <>
                    {m.target.type === 'CLIENT' ? (
                      <Link
                        href={`/clients/${m.target.id}`}
                        className="text-cecaw-blue-700 underline"
                      >
                        {m.target.label}
                      </Link>
                    ) : (
                      m.target.label
                    )}
                    <span className="text-cecaw-gray-500 ml-2 text-xs">
                      {m.target.type === 'CLIENT' ? 'Client' : 'Prospect'}
                    </span>
                  </>
                )}
              </Row>
              <Row label="Agence">
                {m.agency.name}
                {m.zone ? ` — ${m.zone.name}` : ''}
              </Row>
              <Row label="Agent">
                {m.assignedTo
                  ? `${m.assignedTo.firstName} ${m.assignedTo.lastName} (${m.assignedTo.employeeCode})`
                  : 'Non affectée'}
              </Row>
              <Row label="Prévu">
                {fmt(m.scheduledStartAt)} → {fmt(m.scheduledEndAt)}
              </Row>
              {m.description && <Row label="Description">{m.description}</Row>}
              {m.spontaneousReason && <Row label="Motif de la sortie">{m.spontaneousReason}</Row>}
              {m.postponedReason && <Row label="Motif du report">{m.postponedReason}</Row>}
              {m.cancellationReason && <Row label="Motif d’annulation">{m.cancellationReason}</Row>}
              <Row label="Exigences">
                {[
                  m.missionTypeRules.requiresGps && 'position GPS ponctuelle',
                  m.missionTypeRules.requiresPhoto && 'photo',
                  m.missionTypeRules.requiresSupervisorReview &&
                    'relecture hiérarchique avant clôture',
                ]
                  .filter(Boolean)
                  .join(', ') || 'aucune'}
              </Row>
              <Row label="Réalisation">
                Démarrée : {fmt(m.startedAt)} · Terminée : {fmt(m.completedAt)} · Clôturée :{' '}
                {fmt(m.closedAt)}
              </Row>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Affectations</CardTitle>
          </CardHeader>
          <CardContent>
            {m.assignments.length === 0 ? (
              <p className="text-cecaw-gray-700 text-sm">Aucune affectation.</p>
            ) : (
              <ol className="flex flex-col gap-3 text-sm">
                {m.assignments.map((a) => (
                  <li key={a.id} className={a.revokedAt ? 'text-cecaw-gray-500' : ''}>
                    <div className="font-medium">{a.agent}</div>
                    <div className="text-xs">
                      par {a.assignedBy}, le {fmt(a.assignedAt)}
                      {a.revokedAt && ` — retirée le ${fmt(a.revokedAt)}`}
                    </div>
                    {a.reason && <div className="text-xs italic">« {a.reason} »</div>}
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Historique</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="border-cecaw-gray-300 relative flex flex-col gap-3 border-l pl-4 text-sm">
            {m.statusHistory.map((h) => (
              <li key={h.id}>
                <span
                  className="bg-cecaw-blue-700 absolute -left-[5px] mt-1.5 size-2.5 rounded-full"
                  aria-hidden
                />
                <div className="font-medium">
                  {ACTION_LABELS[h.action] ?? h.action} —{' '}
                  {h.fromStatus && h.fromStatus !== h.toStatus
                    ? `${MISSION_STATUS_LABELS[h.fromStatus]} → `
                    : ''}
                  {MISSION_STATUS_LABELS[h.toStatus]}
                </div>
                <div className="text-cecaw-gray-700 text-xs">
                  {fmt(h.changedAt)} par {h.changedBy}
                  {h.newScheduledStartAt &&
                    ` — date prévue : ${fmt(h.previousScheduledStartAt)} → ${fmt(h.newScheduledStartAt)}`}
                </div>
                {h.reason && <div className="text-xs italic">Motif : {h.reason}</div>}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
