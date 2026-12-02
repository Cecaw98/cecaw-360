'use client';
import { ADMIN_IT_REQUIRED_PERMISSIONS, type PermissionCode, type RoleMatrix } from '@cecaw/shared';
import { use, useState } from 'react';
import Link from 'next/link';
import { useRole, useSaveRole } from '@/features/admin/roles-api';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loading, ErrorState, PageHeader } from '@/components/ui/states';
const RESOURCES: Record<string, string> = {
  client: 'Clients',
  prospect: 'Prospects',
  loan: 'Prêts',
  guarantee: 'Garanties et cautions',
  location: 'Localisations',
  mission: 'Missions',
  report: 'Rapports',
  visit: 'Visites',
  evidence: 'Preuves',
  action: 'Actions',
  role: 'Rôles',
  user: 'Utilisateurs',
  agency: 'Agences',
  zone: 'Zones',
  form: 'Formulaires',
  threshold: 'Configurations',
  project: 'Projet',
  audit: 'Audit',
  import: 'Imports',
  dashboard: 'Tableaux de bord',
  promise: 'Promesses',
  debtor: 'Débiteurs',
  tour: 'Tournées',
  export: 'Exports',
  verification: 'Contre-vérifications',
  mission_type: 'Types de mission',
};
const ACTIONS: Record<string, string> = {
  read: 'Consulter',
  create: 'Créer',
  update: 'Modifier',
  manage: 'Administrer',
  assign: 'Affecter',
  submit: 'Soumettre',
  review: 'Revoir',
  verify: 'Vérifier',
  start: 'Démarrer',
  execute: 'Exécuter',
  cancel: 'Annuler',
  postpone: 'Reporter',
  addendum: 'Ajouter un addendum',
  create_spontaneous: 'Déclarer une sortie spontanée',
};
function Matrix({ role }: { role: RoleMatrix }) {
  const [selected, setSelected] = useState(
    role.permissions.filter((p) => p.granted).map((p) => p.code),
  );
  const [q, setQ] = useState('');
  const [reason, setReason] = useState('');
  const save = useSaveRole(role.code);
  const visible = role.permissions.filter((p) =>
    `${RESOURCES[p.resource] ?? p.resource} ${ACTIONS[p.action] ?? p.action} ${p.code}`
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  const groups = [...new Set(visible.map((p) => p.resource))];
  const locked = (code: string) =>
    role.code === 'ADMIN_IT' && ADMIN_IT_REQUIRED_PERMISSIONS.includes(code as PermissionCode);
  const toggle = (codes: string[], checked: boolean) =>
    setSelected((old) =>
      checked
        ? [...new Set([...old, ...codes])]
        : old.filter((c) => locked(c) || !codes.includes(c)),
    );
  const changed =
    JSON.stringify([...selected].sort()) !==
    JSON.stringify(
      role.permissions
        .filter((p) => p.granted)
        .map((p) => p.code)
        .sort(),
    );
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ permissionCodes: selected, expectedRevision: role.revision, reason });
      }}
    >
      <p className="rounded-lg border bg-cecaw-blue-50 p-4 text-sm">
        {selected.length} / {role.permissions.length} permission(s) · {role.userCount}{' '}
        utilisateur(s). Tout le catalogue est présenté et attribuable ; les droits qui sortent du
        profil de référence sont signalés « Hors profil de référence ». Les contrôles par agence, le
        gel des rapports soumis et l’interdiction de se contre-vérifier restent appliqués. Les
        droits essentiels de l’Administrateur IT sont verrouillés ; les autres profils détenus par
        le compte connecté restent en lecture seule.
      </p>
      <div className="flex flex-wrap gap-2">
        <Input
          className="min-w-0 flex-1"
          aria-label="Filtrer les permissions"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher un domaine ou une permission…"
        />
        {role.editable && (
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                toggle(
                  visible.map((p) => p.code),
                  true,
                )
              }
            >
              Tout cocher
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                toggle(
                  visible.map((p) => p.code),
                  false,
                )
              }
            >
              Tout décocher
            </Button>
          </>
        )}
      </div>
      {groups.map((resource) => (
        <Card key={resource}>
          <div className="flex justify-between border-b p-4">
            <h2 className="font-semibold">{RESOURCES[resource] ?? resource}</h2>
            <span className="text-xs">
              {visible.filter((p) => p.resource === resource && selected.includes(p.code)).length} /{' '}
              {visible.filter((p) => p.resource === resource).length}
            </span>
          </div>
          <fieldset
            disabled={!role.editable || save.isPending}
            className="grid gap-3 p-4 md:grid-cols-2"
          >
            {visible
              .filter((p) => p.resource === resource)
              .map((p) => (
                <label key={p.code} className="flex items-start gap-3 text-sm">
                  <input
                    className="mt-1 h-4 w-4"
                    type="checkbox"
                    disabled={locked(p.code)}
                    checked={selected.includes(p.code)}
                    onChange={(e) => toggle([p.code], e.target.checked)}
                  />
                  <span>
                    {ACTIONS[p.action] ?? p.action} ·{' '}
                    {p.scope === 'GLOBAL'
                      ? 'Configuration globale'
                      : p.scope === 'AGENCY'
                        ? 'Agences autorisées'
                        : 'Éléments affectés'}
                    <small className="block font-mono text-xs text-cecaw-gray-700">
                      {p.code}
                      {locked(p.code) && ' · Essentielle — conservée'}
                    </small>
                    {!p.reference && (
                      <small
                        className={`mt-1 inline-block rounded px-1.5 py-0.5 text-xs ${
                          selected.includes(p.code)
                            ? 'bg-cecaw-yellow-50 font-medium text-status-warning'
                            : 'bg-cecaw-gray-100 text-cecaw-gray-700'
                        }`}
                      >
                        Hors profil de référence
                      </small>
                    )}
                  </span>
                </label>
              ))}
          </fieldset>
        </Card>
      ))}
      {role.editable && (
        <div className="sticky bottom-0 flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4">
          <label className="min-w-0 flex-1 text-sm">
            Motif de modification
            <Input
              required
              minLength={5}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Button disabled={save.isPending || !changed}>Enregistrer les habilitations</Button>
        </div>
      )}
      {save.isError && <ErrorState error={save.error} />}
    </form>
  );
}
export default function RolePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const role = useRole(code);
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <Link className="text-sm underline" href="/admin/roles">
        ← Rôles et permissions
      </Link>
      {role.isPending ? (
        <Loading />
      ) : role.isError ? (
        <ErrorState error={role.error} />
      ) : (
        <>
          <PageHeader
            title={role.data.name}
            description={
              role.data.editable
                ? 'Modifier les habilitations de ce profil.'
                : 'Consultation de la matrice ; modification non autorisée pour votre compte.'
            }
          />
          <Matrix key={role.data.revision} role={role.data} />
        </>
      )}
    </div>
  );
}
