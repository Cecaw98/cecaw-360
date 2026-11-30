'use client';

import {
  ACTION_EVENT_LABELS,
  ACTION_STATUS_LABELS,
  ACTION_TYPE_LABELS,
  ApiClientError,
  MISSION_PRIORITIES,
  PRIORITY_LABELS,
  ROLE_LABELS,
  type RoleCode,
  doualaDayKey,
  doualaLocalToIso,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { use, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Select, Textarea } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState, Loading } from '@/components/ui/states';
import {
  ACTION_STATUS_TONE,
  useAction,
  useActionAssignees,
  useActionTransition,
  useUpdateAction,
} from '@/features/actions/api';

type Mode = 'start' | 'complete' | 'verify' | 'reopen' | 'close' | 'remind' | 'escalate' | 'update';

const MODES: Record<
  Mode,
  { button: string; title: string; confirm: string; comment: 'none' | 'optional' | 'required' }
> = {
  start: { button: 'Démarrer', title: 'Démarrer l’action', confirm: 'Démarrer', comment: 'none' },
  complete: {
    button: 'Déclarer réalisée',
    title: 'Déclarer l’action réalisée',
    confirm: 'Enregistrer',
    comment: 'required',
  },
  verify: {
    button: 'Vérifier',
    title: 'Vérifier la réalisation',
    confirm: 'Confirmer la vérification',
    comment: 'optional',
  },
  reopen: {
    button: 'Rouvrir',
    title: 'Rouvrir l’action',
    confirm: 'Rouvrir',
    comment: 'required',
  },
  close: {
    button: 'Clôturer',
    title: 'Clôturer l’action',
    confirm: 'Clôturer',
    comment: 'required',
  },
  remind: {
    button: 'Relancer',
    title: 'Relancer le responsable',
    confirm: 'Envoyer la relance',
    comment: 'optional',
  },
  escalate: {
    button: 'Escalader',
    title: 'Escalader au chef d’agence',
    confirm: 'Escalader',
    comment: 'required',
  },
  update: {
    button: 'Modifier',
    title: 'Modifier l’action',
    confirm: 'Enregistrer',
    comment: 'required',
  },
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-1.5 text-sm">
      <dt className="text-cecaw-gray-700">{label}</dt>
      <dd className="col-span-2">{children}</dd>
    </div>
  );
}

export default function ActionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const action = useAction(id);
  const transition = useActionTransition(id);
  const update = useUpdateAction(id);
  const [mode, setMode] = useState<Mode | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState('');
  const [assignee, setAssignee] = useState('');
  const [priority, setPriority] = useState('');
  const assignees = useActionAssignees(mode === 'update' ? (action.data?.agency.id ?? null) : null);

  if (action.isPending) return <Loading />;
  if (action.isError) return <ErrorState error={action.error} />;
  const a = action.data;

  const open = (m: Mode) => {
    setMode(m);
    setComment('');
    setError(null);
    setDueDate(doualaDayKey(a.dueAt));
    setAssignee(a.assignedTo.id);
    setPriority(a.priority);
  };
  const onError = (e: unknown) =>
    setError(e instanceof ApiClientError ? e.message : 'Opération impossible.');

  const confirm = () => {
    if (!mode) return;
    setError(null);
    const rule = MODES[mode];
    if (rule.comment === 'required' && comment.trim().length < (mode === 'complete' ? 5 : 3))
      return setError('Un motif ou un compte rendu est obligatoire.');
    const done = { onSuccess: () => setMode(null), onError };
    if (mode === 'update') {
      const body: Record<string, unknown> = { reason: comment.trim() };
      const due = doualaLocalToIso(dueDate, '23:59');
      if (dueDate && dueDate !== doualaDayKey(a.dueAt)) body.dueAt = due;
      if (assignee && assignee !== a.assignedTo.id) body.assignedToId = assignee;
      if (priority && priority !== a.priority) body.priority = priority;
      if (Object.keys(body).length === 1) return setError('Aucune modification.');
      return update.mutate(body, done);
    }
    const now = new Date().toISOString();
    const body: Record<string, unknown> =
      mode === 'start'
        ? { recordedAtDevice: now }
        : mode === 'complete'
          ? { recordedAtDevice: now, note: comment.trim() }
          : comment.trim()
            ? { comment: comment.trim() }
            : {};
    transition.mutate({ transition: mode, body }, done);
  };

  const buttons = (Object.keys(MODES) as Mode[]).filter((m) => a.allowedActions.includes(m));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link href="/actions" className="text-cecaw-blue-700 inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> Actions à suivre
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-cecaw-gray-700 font-mono text-sm">{a.reference}</p>
          <h1 className="text-cecaw-blue-900 text-2xl font-bold">
            {ACTION_TYPE_LABELS[a.actionType]}
          </h1>
          <div className="mt-1 flex flex-wrap gap-2">
            <Badge tone={ACTION_STATUS_TONE[a.status]}>{ACTION_STATUS_LABELS[a.status]}</Badge>
            {a.priority !== 'NORMAL' && (
              <Badge tone={a.priority === 'URGENT' ? 'danger' : 'warning'}>
                Priorité {PRIORITY_LABELS[a.priority].toLowerCase()}
              </Badge>
            )}
            {a.escalatedAt && <Badge tone="danger">Escaladée</Badge>}
            {a.fromReport && <Badge tone="info">Issue du rapport</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {buttons.map((m) => (
            <Button
              key={m}
              size="sm"
              variant={m === 'complete' || m === 'verify' ? 'primary' : 'secondary'}
              onClick={() => open(m)}
            >
              {MODES[m].button}
            </Button>
          ))}
        </div>
      </div>
      {error && !mode && <Alert tone="danger">{error}</Alert>}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Informations</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-cecaw-gray-100 divide-y">
              <Row label="Description">{a.description}</Row>
              <Row label="Responsable">{a.assignedTo.name}</Row>
              <Row label="Échéance">
                <span className={a.overdue ? 'text-status-danger font-semibold' : ''}>
                  {formatDateTimeDouala(a.dueAt)}
                </span>
              </Row>
              <Row label="Agence">{a.agency.name}</Row>
              <Row label="Origine">
                {a.mission ? (
                  <Link
                    href={`/missions/${a.mission.id}`}
                    className="text-cecaw-blue-700 underline"
                  >
                    {a.mission.reference} — {a.mission.title}
                  </Link>
                ) : (
                  '—'
                )}
                {a.sourceReportId && (
                  <div>
                    <Link
                      href={`/reports/${a.sourceReportId}`}
                      className="text-cecaw-blue-700 text-xs underline"
                    >
                      Rapport d’origine
                    </Link>
                  </div>
                )}
                {a.discrepancies.map((d) => (
                  <div key={`${d.verificationId}-${d.fieldCode}`}>
                    <Link
                      href={`/verifications/${d.verificationId}`}
                      className="text-cecaw-blue-700 text-xs underline"
                    >
                      Écart de contre-vérification : {d.label}
                    </Link>
                  </div>
                ))}
              </Row>
              {a.clientLabel && <Row label="Client">{a.clientLabel}</Row>}
              <Row label="Créée par">
                {a.createdBy.name}, le {formatDateTimeDouala(a.createdAt)}
              </Row>
              {a.completedAt && (
                <Row label="Réalisation">
                  {formatDateTimeDouala(a.completedAt)}{' '}
                  {a.completedOnTime ? (
                    <Badge tone="success">Dans les délais</Badge>
                  ) : (
                    <Badge tone="warning">Après l’échéance</Badge>
                  )}
                  {a.completedReceivedAt && (
                    <div className="text-cecaw-gray-700 text-xs">
                      Reçue par le serveur le {formatDateTimeDouala(a.completedReceivedAt)}
                    </div>
                  )}
                  {a.completionNote && <p className="mt-1">{a.completionNote}</p>}
                </Row>
              )}
              {a.verifiedAt && (
                <Row label="Vérification">
                  {a.verifiedBy?.name}, le {formatDateTimeDouala(a.verifiedAt)}
                </Row>
              )}
              {a.closureReason && <Row label="Motif de clôture">{a.closureReason}</Row>}
              {a.lastReminderAt && (
                <Row label="Dernière relance">{formatDateTimeDouala(a.lastReminderAt)}</Row>
              )}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Historique</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-2 text-sm">
              {a.history.map((h) => (
                <li key={h.id}>
                  <span className="font-medium">{ACTION_EVENT_LABELS[h.kind]}</span>
                  <div className="text-cecaw-gray-700 text-xs">
                    {formatDateTimeDouala(h.changedAt)} · {h.changedBy}
                  </div>
                  {h.comment && <div className="text-xs">{h.comment}</div>}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={!!mode}
        title={mode ? `${MODES[mode].title} — ${a.reference}` : ''}
        confirmLabel={mode ? MODES[mode].confirm : ''}
        busy={transition.isPending || update.isPending}
        tone={mode === 'escalate' || mode === 'close' ? 'danger' : 'primary'}
        onCancel={() => setMode(null)}
        onConfirm={confirm}
      >
        {error && <Alert tone="danger">{error}</Alert>}
        {mode === 'update' && (
          <>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="upd-due">Échéance</Label>
              <Input
                id="upd-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="upd-assignee">Responsable</Label>
              <Select
                id="upd-assignee"
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
              >
                <option value={a.assignedTo.id}>{a.assignedTo.name}</option>
                {assignees.data?.items
                  .filter((u) => u.id !== a.assignedTo.id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.employeeCode}) —{' '}
                      {u.roles.map((r) => ROLE_LABELS[r as RoleCode] ?? r).join(', ')}
                    </option>
                  ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="upd-priority">Priorité</Label>
              <Select
                id="upd-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                {MISSION_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </Select>
            </div>
          </>
        )}
        {mode && MODES[mode].comment !== 'none' && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="act-comment">
              {mode === 'complete'
                ? 'Compte rendu de réalisation'
                : mode === 'update'
                  ? 'Motif de la modification'
                  : MODES[mode].comment === 'required'
                    ? 'Motif'
                    : 'Commentaire (facultatif)'}
            </Label>
            <Textarea
              id="act-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
        )}
        {mode === 'verify' && (
          <p className="text-cecaw-gray-700 text-xs">
            Vous attestez avoir contrôlé la réalisation. Le responsable de l’action ne peut pas la
            vérifier lui-même.
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
