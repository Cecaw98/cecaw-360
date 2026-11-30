'use client';

import { EXPORT_LABELS, type ExportKind, INSTITUTION_NAME } from '@cecaw/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { PageHeader } from '@/components/ui/states';
import { useState } from 'react';
import { DashboardFilters, useDashboardFilters } from '@/features/dashboards/dashboard-parts';
import { useSession } from '@/features/auth/use-session';
import { ExportButton } from '@/features/exports/download';
import { can } from '@/lib/permissions';
import type { PermissionResource } from '@cecaw/shared';

const EXPORTS: {
  kind: ExportKind;
  description: string;
  read: PermissionResource;
  formats: ('csv' | 'pdf')[];
  usesPeriod: boolean;
}[] = [
  {
    kind: 'planning',
    description: 'Missions prévues sur la période : horaires, agent, cible, statut, retard.',
    read: 'mission',
    formats: ['csv'],
    usesPeriod: true,
  },
  {
    kind: 'overdue-actions',
    description:
      'Actions ouvertes dont l’échéance est dépassée, à ce jour, avec les jours de retard.',
    read: 'action',
    formats: ['csv'],
    usesPeriod: false,
  },
  {
    kind: 'agency-results',
    description: 'Indicateurs K01 à K10 par agence, avec numérateurs et dénominateurs.',
    read: 'dashboard',
    formats: ['csv', 'pdf'],
    usesPeriod: true,
  },
  {
    kind: 'debtors',
    description:
      'Débiteurs du snapshot et leur situation sur la période (dont la liste sans action).',
    read: 'debtor',
    formats: ['csv'],
    usesPeriod: true,
  },
];

/** Exports contrôlés (§4.32) : mêmes droits et même périmètre que les listes. */
export default function ExportsPage() {
  const { data: session } = useSession();
  const f = useDashboardFilters();
  const [coverage, setCoverage] = useState('');
  const perms = session?.user.permissions ?? [];
  const available = EXPORTS.filter((e) => can(perms, e.read, 'read'));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <PageHeader
        title="Exports"
        description={`Chaque fichier porte le nom de l’institution (${INSTITUTION_NAME}), le périmètre, la période, la date de production, son auteur et la source des chiffres. Les exports sont journalisés.`}
      />
      <DashboardFilters f={f} />
      <div className="grid gap-3 md:grid-cols-2">
        {available.map((e) => (
          <Card key={e.kind}>
            <CardHeader>
              <CardTitle>{EXPORT_LABELS[e.kind]}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-cecaw-gray-700 text-sm">{e.description}</p>
              {e.kind === 'debtors' && (
                <Select
                  aria-label="Situation des débiteurs"
                  value={coverage}
                  onChange={(ev) => setCoverage(ev.target.value)}
                >
                  <option value="">Tous les débiteurs</option>
                  <option value="WITHOUT_ACTION">Sans action</option>
                  <option value="WITH_ACTION">Avec action</option>
                  <option value="CONTACTED">Contact effectif</option>
                  <option value="ATTEMPT_ONLY">Tentative sans contact</option>
                </Select>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                {e.formats.map((format) => (
                  <ExportButton
                    key={format}
                    kind={e.kind}
                    format={format}
                    label={`${EXPORT_LABELS[e.kind]} (${format.toUpperCase()})`}
                    query={{
                      ...(e.usesPeriod ? { from: f.query.from, to: f.query.to } : {}),
                      agencyId: f.query.agencyId,
                      ...(e.kind === 'debtors' && coverage ? { coverage } : {}),
                    }}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      {available.length === 0 && (
        <p className="text-cecaw-gray-700 text-sm">Aucun export disponible pour votre profil.</p>
      )}
    </div>
  );
}
