'use client';
import type { AdminUser, UserCreated, UserProfileUpdate } from '@cecaw/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
export function UserProfileEditor({ user }: { user: AdminUser }) {
  const [editing, setEditing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState<string | null>(null);
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['admin-user', user.id] });
    void qc.invalidateQueries({ queryKey: ['admin-users'] });
  };
  const save = useMutation({
    mutationFn: (body: UserProfileUpdate) =>
      api.request(`/admin/users/${user.id}/profile`, { method: 'PATCH', body }),
    onSuccess: () => {
      setEditing(false);
      invalidate();
    },
  });
  const reset = useMutation({
    mutationFn: () =>
      api.request<UserCreated>(`/admin/users/${user.id}/reset-password`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: (data) => {
      setPassword(data.temporaryPassword);
      setResetting(false);
      invalidate();
    },
  });
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="font-semibold">Coordonnées et accès</h2>
      <p className="text-sm">
        {user.email} · {user.phone ?? 'Téléphone non renseigné'}
      </p>
      {user.manageable && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setEditing(!editing)}>
            Modifier les coordonnées
          </Button>
          <Button variant="secondary" onClick={() => setResetting(!resetting)}>
            Réinitialiser le mot de passe
          </Button>
        </div>
      )}
      {editing && (
        <form
          className="grid gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({
              firstName: String(f.get('firstName')),
              lastName: String(f.get('lastName')),
              email: String(f.get('email')),
              phone: String(f.get('phone')) || null,
              reason: String(f.get('reason')),
              expectedUpdatedAt: user.updatedAt,
            });
          }}
        >
          <label>
            Prénom
            <Input name="firstName" defaultValue={user.firstName} required maxLength={100} />
          </label>
          <label>
            Nom
            <Input name="lastName" defaultValue={user.lastName} required maxLength={100} />
          </label>
          <label>
            E-mail
            <Input name="email" type="email" defaultValue={user.email} required />
          </label>
          <label>
            Téléphone
            <Input name="phone" type="tel" defaultValue={user.phone ?? ''} maxLength={30} />
          </label>
          <label className="md:col-span-2">
            Motif
            <Input name="reason" required minLength={5} maxLength={500} />
          </label>
          <Button disabled={save.isPending}>Enregistrer les coordonnées</Button>
          {save.isError && <ErrorState error={save.error} />}
        </form>
      )}
      {resetting && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            reset.mutate();
          }}
        >
          <p className="text-sm">Les sessions de cet utilisateur seront immédiatement révoquées.</p>
          <label>
            Motif de réinitialisation
            <Input
              required
              minLength={5}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Button disabled={reset.isPending}>Confirmer la réinitialisation</Button>
          {reset.isError && <ErrorState error={reset.error} />}
        </form>
      )}
      {password && (
        <div className="rounded-lg border bg-cecaw-blue-50 p-3">
          <p className="text-sm">
            Mot de passe provisoire affiché une seule fois dans cette fiche. Transmettez-le par un
            canal sûr.
          </p>
          <Input aria-label="Nouveau mot de passe provisoire" readOnly value={password} />
          <Button className="mt-2" variant="secondary" onClick={() => setPassword(null)}>
            Masquer le mot de passe
          </Button>
        </div>
      )}
    </Card>
  );
}
