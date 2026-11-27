'use client';

import { ApiClientError, type MissionDetail, doualaLocalToIso } from '@cecaw/shared';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FieldError, Select, Textarea } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAssignableAgents, useMissionAction } from './api';

type Action = 'assign' | 'reassign' | 'accept' | 'postpone' | 'reschedule' | 'cancel';

const LABELS: Record<Action, string> = {
  assign: 'Affecter',
  reassign: 'Réaffecter',
  accept: 'Accepter',
  postpone: 'Reporter',
  reschedule: 'Reprogrammer',
  cancel: 'Annuler la mission',
};

/** Actions proposées par le serveur (allowedActions) ; l'API revérifie chaque demande. */
export function MissionActions({ mission }: { mission: MissionDetail }) {
  const [open, setOpen] = useState<Action | null>(null);
  const [agentId, setAgentId] = useState('');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState('');
  const [start, setStart] = useState('08:00');
  const [end, setEnd] = useState('09:00');
  const [error, setError] = useState<string | null>(null);
  const agents = useAssignableAgents(
    open === 'assign' || open === 'reassign' ? mission.agency.id : undefined,
  );
  const mutation = useMissionAction(mission.id);
  const actions = mission.allowedActions.filter((a): a is Action => a in LABELS);

  if (actions.length === 0) return null;

  const close = () => {
    setOpen(null);
    setReason('');
    setAgentId('');
    setDate('');
    setError(null);
  };

  const submit = () => {
    if (!open) return;
    const body: Record<string, unknown> = {};
    if (open === 'assign' || open === 'reassign') {
      body.agentId = agentId;
      if (reason) body.reason = reason;
    }
    if (open === 'cancel' || open === 'postpone') body.reason = reason;
    if ((open === 'postpone' && date) || open === 'reschedule') {
      body.scheduledStartAt = doualaLocalToIso(date, start);
      body.scheduledEndAt = doualaLocalToIso(date, end);
    }
    mutation.mutate(
      { action: open === 'reassign' ? 'assign' : open, body },
      {
        onSuccess: close,
        onError: (e) => setError(e instanceof ApiClientError ? e.message : 'Action impossible.'),
      },
    );
  };

  const needsReason = open === 'reassign' || open === 'postpone' || open === 'cancel';
  const needsDate = open === 'postpone' || open === 'reschedule';

  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((a) => (
        <Button
          key={a}
          variant={a === 'cancel' ? 'secondary' : 'primary'}
          size="sm"
          onClick={() => setOpen(a)}
        >
          {LABELS[a]}
        </Button>
      ))}
      <ConfirmDialog
        open={open !== null}
        title={open ? `${LABELS[open]} — ${mission.reference}` : ''}
        confirmLabel={open ? LABELS[open] : ''}
        tone={open === 'cancel' ? 'danger' : 'primary'}
        busy={mutation.isPending}
        onCancel={close}
        onConfirm={submit}
      >
        {(open === 'assign' || open === 'reassign') && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agent">Agent</Label>
            <Select
              id="agent"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              required
            >
              <option value="">Choisir un agent…</option>
              {(agents.data ?? [])
                .filter((a) => a.id !== mission.assignedTo?.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.lastName} {a.firstName} ({a.employeeCode})
                  </option>
                ))}
            </Select>
          </div>
        )}
        {needsDate && (
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-3 flex flex-col gap-1.5 sm:col-span-1">
              <Label htmlFor="date">
                {open === 'postpone' ? 'Nouvelle date (facultatif)' : 'Nouvelle date'}
              </Label>
              <Input
                id="date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required={open === 'reschedule'}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="start">Début</Label>
              <Input
                id="start"
                type="time"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="end">Fin</Label>
              <Input id="end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
            <p className="text-cecaw-gray-500 col-span-3 text-xs">Heures de Douala.</p>
          </div>
        )}
        {(needsReason || open === 'assign') && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="reason">
              {needsReason ? 'Motif (obligatoire)' : 'Commentaire (facultatif)'}
            </Label>
            <Textarea
              id="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required={needsReason}
              minLength={needsReason ? 3 : undefined}
            />
            <FieldError message={undefined} />
          </div>
        )}
        {open === 'cancel' && (
          <Alert tone="warning">
            La mission restera consultable avec son motif. Cette action est journalisée.
          </Alert>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
      </ConfirmDialog>
    </div>
  );
}
