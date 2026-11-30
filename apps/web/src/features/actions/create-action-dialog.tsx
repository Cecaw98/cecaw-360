'use client';

import {
  ACTION_TYPES,
  ACTION_TYPE_LABELS,
  ApiClientError,
  MISSION_PRIORITIES,
  PRIORITY_LABELS,
  ROLE_LABELS,
  type ActionType,
  type RoleCode,
  doualaDayKey,
  doualaLocalToIso,
} from '@cecaw/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Select, Textarea } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useActionAssignees, useCreateAction } from './api';

/**
 * Création d'une action (F-016) depuis une mission ou un écart de contre-vérification.
 * Les responsables proposés sont filtrés par l'API (agence, habilitation, portée).
 */
export function CreateActionDialog({
  open,
  onClose,
  agencyId,
  origin,
  title,
  defaultType = 'FOLLOW_UP',
  defaultAssigneeId,
}: {
  open: boolean;
  onClose: () => void;
  agencyId: string;
  origin: { missionId: string } | { discrepancy: { verificationId: string; fieldCode: string } };
  title: string;
  defaultType?: ActionType;
  defaultAssigneeId?: string;
}) {
  const router = useRouter();
  const assignees = useActionAssignees(open ? agencyId : null);
  const create = useCreateAction();
  const [idempotencyKey, setKey] = useState(() => crypto.randomUUID());
  const [actionType, setType] = useState<ActionType>(defaultType);
  const [description, setDescription] = useState('');
  const [assignedToId, setAssignee] = useState(defaultAssigneeId ?? '');
  const [date, setDate] = useState(() => doualaDayKey(new Date(Date.now() + 7 * 86_400_000)));
  const [priority, setPriority] = useState('NORMAL');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    setError(null);
    if (description.trim().length < 3) return setError('Décrivez l’action à mener.');
    if (!assignedToId) return setError('Choisissez le responsable.');
    create.mutate(
      {
        idempotencyKey,
        body: {
          actionType,
          description: description.trim(),
          assignedToId,
          dueAt: doualaLocalToIso(date, '23:59'),
          priority,
          ...origin,
        },
      },
      {
        onSuccess: (a) => {
          setKey(crypto.randomUUID());
          router.push(`/actions/${a.id}`);
        },
        onError: (e) => setError(e instanceof ApiClientError ? e.message : 'Création impossible.'),
      },
    );
  };

  return (
    <ConfirmDialog
      open={open}
      title={title}
      confirmLabel="Créer l’action"
      busy={create.isPending}
      onCancel={onClose}
      onConfirm={submit}
    >
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="act-type">Type</Label>
        <Select
          id="act-type"
          value={actionType}
          onChange={(e) => setType(e.target.value as ActionType)}
        >
          {ACTION_TYPES.map((t) => (
            <option key={t} value={t}>
              {ACTION_TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="act-description">Description</Label>
        <Textarea
          id="act-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="act-assignee">Responsable</Label>
        <Select
          id="act-assignee"
          value={assignedToId}
          onChange={(e) => setAssignee(e.target.value)}
          disabled={assignees.isPending}
        >
          <option value="">{assignees.isPending ? 'Chargement…' : 'Choisir le responsable'}</option>
          {assignees.data?.items.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.employeeCode}) —{' '}
              {u.roles.map((r) => ROLE_LABELS[r as RoleCode] ?? r).join(', ')}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="act-due">Échéance</Label>
          <Input id="act-due" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="act-priority">Priorité</Label>
          <Select id="act-priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
            {MISSION_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </Select>
        </div>
      </div>
    </ConfirmDialog>
  );
}
