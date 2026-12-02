'use client';

import { ApiClientError, type RoleCode, type UserCreated } from '@cecaw/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAgencies, useCreateUser } from './api';
import { RolesField, ScopeFields } from './user-fields';

const EMPTY = { employeeCode: '', firstName: '', lastName: '', email: '', phone: '' };

export function CreateUserForm({
  onClose,
  initialRoles = [],
}: {
  onClose: () => void;
  initialRoles?: RoleCode[];
}) {
  const agencies = useAgencies();
  const create = useCreateUser();
  const [identity, setIdentity] = useState(EMPTY);
  const [roles, setRoles] = useState<RoleCode[]>(initialRoles);
  const [scope, setScope] = useState<{ agencyId: string | null; scopeAgencyIds: string[] }>({
    agencyId: null,
    scopeAgencyIds: [],
  });
  const [created, setCreated] = useState<UserCreated | null>(null);

  const field = (name: keyof typeof EMPTY, label: string, type = 'text') => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`new-${name}`}>{label}</Label>
      <Input
        id={`new-${name}`}
        type={type}
        minLength={name === 'employeeCode' ? 3 : undefined}
        maxLength={name === 'employeeCode' ? 20 : undefined}
        value={identity[name]}
        onChange={(e) =>
          setIdentity({
            ...identity,
            [name]: name === 'employeeCode' ? e.target.value.toUpperCase() : e.target.value,
          })
        }
      />
    </div>
  );

  if (created)
    return (
      <Card>
        <CardHeader>
          <CardTitle>Compte créé : {created.user.employeeCode}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Alert tone="warning">
            Mot de passe provisoire, affiché <strong>une seule fois</strong> : transmettez-le à
            l’intéressé par un canal sûr. Il n’est conservé nulle part en clair.
          </Alert>
          <p
            className="bg-cecaw-gray-100 rounded-md px-3 py-2 font-mono text-lg"
            aria-label="Mot de passe provisoire"
          >
            {created.temporaryPassword}
          </p>
          <p className="text-cecaw-gray-700 text-xs">
            Le changement de mot de passe par l’utilisateur n’est pas encore disponible dans le MVP
            (limite documentée) : à prévoir avant toute utilisation avec des données réelles.
          </p>
          <div className="flex gap-2">
            <Button asChild variant="secondary">
              <Link href={`/admin/users/${created.user.id}`}>Ouvrir la fiche</Link>
            </Button>
            <Button
              onClick={() => {
                setCreated(null);
                onClose();
              }}
            >
              Terminer
            </Button>
          </div>
        </CardContent>
      </Card>
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Nouveau compte</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(
              {
                ...identity,
                phone: identity.phone || undefined,
                roles,
                ...scope,
              },
              {
                onSuccess: (res) => {
                  setCreated(res);
                  setIdentity(EMPTY);
                  setRoles([]);
                  setScope({ agencyId: null, scopeAgencyIds: [] });
                },
              },
            );
          }}
        >
          <div className="grid gap-3 md:grid-cols-3">
            {field('employeeCode', 'Matricule')}
            {field('firstName', 'Prénom')}
            {field('lastName', 'Nom')}
            {field('email', 'Adresse e-mail', 'email')}
            {field('phone', 'Téléphone (facultatif)', 'tel')}
          </div>
          <RolesField value={roles} onChange={setRoles} />
          {agencies.data && (
            <ScopeFields
              agencies={agencies.data}
              roles={roles}
              agencyId={scope.agencyId}
              scopeAgencyIds={scope.scopeAgencyIds}
              onChange={setScope}
            />
          )}
          {create.isError && (
            <Alert tone="danger">
              {create.error instanceof ApiClientError
                ? create.error.message
                : 'Création impossible.'}
            </Alert>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? 'Création…' : 'Créer le compte'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
