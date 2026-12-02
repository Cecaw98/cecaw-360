'use client';
import { UserProfileEditor } from '@/features/admin/user-profile-editor';

import { ApiClientError, ROLE_LABELS, type RoleCode, formatDateTimeDouala } from '@cecaw/shared';
import Link from 'next/link';
import { use, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Textarea } from '@/components/ui/form-controls';
import { Label } from '@/components/ui/label';
import { ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useAdminUser, useAgencies, useChangeUser } from '@/features/admin/api';
import { RolesField, ScopeFields } from '@/features/admin/user-fields';

type Edit = 'roles' | 'scope' | 'deactivate' | 'reactivate' | null;

const TITLES: Record<Exclude<Edit, null>, [string, string]> = {
  roles: ['Modifier les rôles', 'Enregistrer les rôles'],
  scope: ['Modifier l’agence et le périmètre', 'Enregistrer le périmètre'],
  deactivate: ['Désactiver le compte', 'Désactiver'],
  reactivate: ['Réactiver le compte', 'Réactiver'],
};

export default function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const user = useAdminUser(id);
  const agencies = useAgencies();
  const change = useChangeUser(id);
  const [edit, setEdit] = useState<Edit>(null);
  const [reason, setReason] = useState('');
  const [roles, setRoles] = useState<RoleCode[]>([]);
  const [scope, setScope] = useState<{ agencyId: string | null; scopeAgencyIds: string[] }>({
    agencyId: null,
    scopeAgencyIds: [],
  });

  if (user.isPending) return <Loading />;
  if (user.isError) return <ErrorState error={user.error} />;
  const u = user.data;

  function open(kind: Exclude<Edit, null>) {
    setRoles(u.roles);
    setScope({ agencyId: u.agency?.id ?? null, scopeAgencyIds: u.scopeAgencies.map((a) => a.id) });
    setReason('');
    change.reset();
    setEdit(kind);
  }

  function confirm() {
    if (!edit) return;
    const onSuccess = () => setEdit(null);
    if (edit === 'roles') change.mutate({ kind: 'roles', body: { roles, reason } }, { onSuccess });
    else if (edit === 'scope')
      change.mutate({ kind: 'scope', body: { ...scope, reason } }, { onSuccess });
    else change.mutate({ kind: edit, body: { reason } }, { onSuccess });
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader
        title={`${u.lastName} ${u.firstName}`}
        description={`${u.employeeCode} · ${u.email}${u.phone ? ` · ${u.phone}` : ''}`}
        actions={
          <Link href="/admin/users" className="text-cecaw-blue-700 text-sm hover:underline">
            ← Tous les utilisateurs
          </Link>
        }
      />
      <UserProfileEditor key={u.id} user={u}/>
      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Compte</CardTitle>
          <Badge tone={u.active ? 'success' : 'neutral'}>{u.active ? 'Actif' : 'Désactivé'}</Badge>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm md:grid-cols-2">
          <div>
            <div className="text-cecaw-gray-700 text-xs">Rôles</div>
            <div>{u.roles.map((r) => ROLE_LABELS[r]).join(', ')}</div>
          </div>
          <div>
            <div className="text-cecaw-gray-700 text-xs">Agence de rattachement</div>
            <div>{u.agency ? `${u.agency.code} — ${u.agency.name}` : 'Profil transverse'}</div>
          </div>
          <div className="md:col-span-2">
            <div className="text-cecaw-gray-700 text-xs">Périmètre</div>
            <div>{u.scopeAgencies.map((a) => `${a.code} — ${a.name}`).join(' · ')}</div>
          </div>
          <div>
            <div className="text-cecaw-gray-700 text-xs">Dernière connexion</div>
            <div>{u.lastLoginAt ? formatDateTimeDouala(u.lastLoginAt) : 'Jamais'}</div>
          </div>
          <div>
            <div className="text-cecaw-gray-700 text-xs">Créé le</div>
            <div>{formatDateTimeDouala(u.createdAt)}</div>
          </div>
          {u.lockedUntil && new Date(u.lockedUntil) > new Date() && (
            <Alert tone="warning" className="md:col-span-2">
              Compte verrouillé après des tentatives répétées jusqu’au{' '}
              {formatDateTimeDouala(u.lockedUntil)}.
            </Alert>
          )}
        </CardContent>
      </Card>

      {u.manageable ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => open('roles')}>
            Modifier les rôles
          </Button>
          <Button variant="secondary" onClick={() => open('scope')}>
            Modifier le périmètre
          </Button>
          {u.active ? (
            <Button
              className="bg-status-danger hover:bg-status-danger/90"
              onClick={() => open('deactivate')}
            >
              Désactiver le compte
            </Button>
          ) : (
            <Button onClick={() => open('reactivate')}>Réactiver le compte</Button>
          )}
        </div>
      ) : (
        <p className="text-cecaw-gray-700 text-sm">
          Consultation seule (votre propre compte, ou profil sans droit d’administration).
        </p>
      )}

      <ConfirmDialog
        open={edit !== null}
        title={edit ? TITLES[edit][0] : ''}
        confirmLabel={edit ? TITLES[edit][1] : ''}
        tone={edit === 'deactivate' ? 'danger' : 'primary'}
        busy={change.isPending}
        onCancel={() => setEdit(null)}
        onConfirm={confirm}
      >
        {edit === 'deactivate' && (
          <p>Toutes les sessions de ce compte seront fermées immédiatement.</p>
        )}
        {edit === 'roles' && <RolesField value={roles} onChange={setRoles} />}
        {edit === 'scope' && agencies.data && (
          <ScopeFields
            agencies={agencies.data}
            roles={u.roles}
            agencyId={scope.agencyId}
            scopeAgencyIds={scope.scopeAgencyIds}
            onChange={setScope}
          />
        )}
        <div className="flex flex-col gap-1">
          <Label htmlFor="adm-reason">Motif (obligatoire)</Label>
          <Textarea
            id="adm-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
          />
        </div>
        {change.isError && (
          <Alert tone="danger">
            {change.error instanceof ApiClientError
              ? change.error.message
              : 'Modification impossible.'}
          </Alert>
        )}
      </ConfirmDialog>
    </div>
  );
}
