'use client';

import {
  ApiClientError,
  ROLE_LABELS,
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
import { useCreateVerification, useEligibleVerifiers } from './api';

/**
 * Création d'une contre-vérification indépendante (F-014). Seuls des contrôleurs habilités et
 * indépendants du rapport sont proposés ; l'API revérifie la séparation des tâches.
 */
export function CounterVerifyDialog({
  reportId,
  missionReference,
  open,
  onClose,
}: {
  reportId: string;
  missionReference: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const verifiers = useEligibleVerifiers(open ? reportId : null);
  const create = useCreateVerification(reportId);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [assignedToId, setAssignedToId] = useState('');
  const [date, setDate] = useState(() => doualaDayKey(new Date()));
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('10:00');
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    setError(null);
    if (!assignedToId) return setError('Choisissez le contrôleur.');
    if (!date || !start || !end) return setError('Indiquez la date et le créneau.');
    create.mutate(
      {
        idempotencyKey,
        body: {
          originalReportId: reportId,
          assignedToId,
          scheduledStartAt: doualaLocalToIso(date, start),
          scheduledEndAt: doualaLocalToIso(date, end),
          ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
        },
      },
      {
        onSuccess: (cv) => router.push(`/verifications/${cv.id}`),
        onError: (e) => setError(e instanceof ApiClientError ? e.message : 'Création impossible.'),
      },
    );
  };

  return (
    <ConfirmDialog
      open={open}
      title={`Contre-vérifier — ${missionReference}`}
      confirmLabel="Créer la contre-visite"
      busy={create.isPending}
      onCancel={onClose}
      onConfirm={submit}
    >
      <p className="text-cecaw-gray-700 text-xs">
        Une mission de contrôle liée est créée et affectée. Le contrôleur la réalise sur
        l’application terrain sans voir le constat initial, qui n’est jamais modifié.
      </p>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="cv-verifier">Contrôleur</Label>
        <Select
          id="cv-verifier"
          value={assignedToId}
          onChange={(e) => setAssignedToId(e.target.value)}
          disabled={verifiers.isPending}
        >
          <option value="">
            {verifiers.isPending ? 'Chargement…' : 'Choisir un contrôleur indépendant'}
          </option>
          {verifiers.data?.items.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.employeeCode}) —{' '}
              {u.roles.map((r) => ROLE_LABELS[r as RoleCode] ?? r).join(', ')}
            </option>
          ))}
        </Select>
        <p className="text-cecaw-gray-700 text-xs">
          L’auteur du rapport et l’agent de la mission contrôlée sont exclus.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cv-date">Date</Label>
          <Input id="cv-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cv-start">Début</Label>
          <Input
            id="cv-start"
            type="time"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cv-end">Fin</Label>
          <Input id="cv-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="cv-instructions">Consignes (facultatif)</Label>
        <Textarea
          id="cv-instructions"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
        />
      </div>
    </ConfirmDialog>
  );
}
