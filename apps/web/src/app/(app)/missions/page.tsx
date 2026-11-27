'use client';

import {
  DOMAIN_LABELS,
  MISSION_DOMAINS,
  MISSION_STATUSES,
  MISSION_STATUS_LABELS,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useSession } from '@/features/auth/use-session';
import { useMissions } from '@/features/missions/api';
import { MissionStatusBadge } from '@/features/missions/mission-status';
import { can } from '@/lib/permissions';

function MissionsList() {
  const router = useRouter();
  const params = useSearchParams();
  const { data: session } = useSession();
  const get = (k: string) => params.get(k) ?? '';
  const page = Number(params.get('page') ?? 1);

  const query = {
    page,
    pageSize: 25,
    status: get('status') || undefined,
    domain: get('domain') || undefined,
    agencyId: get('agencyId') || undefined,
    late: get('late') || undefined,
    spontaneous: get('spontaneous') || undefined,
    agentId: get('agentId') || undefined,
    q: get('q') || undefined,
    from: get('from') || undefined,
    to: get('to') || undefined,
    sort: 'scheduledStartAt:desc',
  };
  const missions = useMissions(query);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    router.replace(`/missions?${next.toString()}`);
  };

  const scope = session?.user.agencyScope ?? [];
  const canCreate = session ? can(session.user.permissions, 'mission', 'create') : false;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title="Missions"
        description="Missions planifiées, déclarées et réalisées de votre périmètre."
        actions={
          canCreate && (
            <Button asChild>
              <Link href="/missions/new">
                <Plus className="size-4" aria-hidden />
                Nouvelle mission
              </Link>
            </Button>
          )
        }
      />

      <Card className="grid gap-3 p-4 md:grid-cols-3 lg:grid-cols-6">
        <Input
          aria-label="Rechercher par référence ou objet"
          placeholder="Référence ou objet…"
          defaultValue={get('q')}
          onKeyDown={(e) => {
            if (e.key === 'Enter') setParam('q', e.currentTarget.value.trim());
          }}
        />
        <Select
          aria-label="Statut"
          value={get('status')}
          onChange={(e) => setParam('status', e.target.value)}
        >
          <option value="">Tous les statuts</option>
          {MISSION_STATUSES.filter((s) => s !== 'DRAFT').map((s) => (
            <option key={s} value={s}>
              {MISSION_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Domaine"
          value={get('domain')}
          onChange={(e) => setParam('domain', e.target.value)}
        >
          <option value="">Tous les domaines</option>
          {MISSION_DOMAINS.map((d) => (
            <option key={d} value={d}>
              {DOMAIN_LABELS[d]}
            </option>
          ))}
        </Select>
        {scope.length > 1 ? (
          <Select
            aria-label="Agence"
            value={get('agencyId')}
            onChange={(e) => setParam('agencyId', e.target.value)}
          >
            <option value="">Toutes mes agences</option>
            {scope.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        ) : (
          <div />
        )}
        <Select
          aria-label="Retard"
          value={get('late')}
          onChange={(e) => setParam('late', e.target.value)}
        >
          <option value="">Retard : indifférent</option>
          <option value="true">En retard uniquement</option>
          <option value="false">Sans retard</option>
        </Select>
        <Select
          aria-label="Origine"
          value={get('spontaneous')}
          onChange={(e) => setParam('spontaneous', e.target.value)}
        >
          <option value="">Planifiées et spontanées</option>
          <option value="false">Planifiées</option>
          <option value="true">Sorties spontanées</option>
        </Select>
      </Card>

      {(get('from') || get('to')) && (
        <p className="text-cecaw-gray-700 text-sm">
          Période filtrée depuis le planning.{' '}
          <button
            type="button"
            className="text-cecaw-blue-700 underline"
            onClick={() => router.replace('/missions')}
          >
            Retirer tous les filtres
          </button>
        </p>
      )}

      {missions.isPending ? (
        <Loading />
      ) : missions.isError ? (
        <ErrorState error={missions.error} />
      ) : missions.data.items.length === 0 ? (
        <EmptyState>Aucune mission ne correspond à ces critères.</EmptyState>
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Liste des missions</caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Référence</th>
                  <th className="px-3 py-2">Objet</th>
                  <th className="px-3 py-2">Cible</th>
                  <th className="px-3 py-2">Agent</th>
                  <th className="px-3 py-2">Début prévu</th>
                  <th className="px-3 py-2">Statut</th>
                </tr>
              </thead>
              <tbody>
                {missions.data.items.map((m) => (
                  <tr
                    key={m.id}
                    className="border-cecaw-gray-100 hover:bg-cecaw-blue-50/50 border-t"
                  >
                    <td className="px-3 py-2 font-mono text-xs">
                      <Link
                        href={`/missions/${m.id}`}
                        className="text-cecaw-blue-700 underline-offset-2 hover:underline"
                      >
                        {m.reference}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{m.missionType.name}</div>
                      <div className="text-cecaw-gray-700 text-xs">
                        {m.agency.name}
                        {m.spontaneous && (
                          <Badge tone="info" className="ml-2">
                            Spontanée
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2">{m.target.label}</td>
                    <td className="px-3 py-2">
                      {m.assignedTo ? (
                        `${m.assignedTo.firstName} ${m.assignedTo.lastName}`
                      ) : (
                        <span className="text-cecaw-gray-500">Non affectée</span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {m.scheduledStartAt ? formatDateTimeDouala(m.scheduledStartAt) : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <MissionStatusBadge status={m.status} late={m.late} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pagination
            page={missions.data.page}
            pageSize={missions.data.pageSize}
            total={missions.data.total}
            onPage={(p) => setParam('page', String(p))}
          />
        </>
      )}
    </div>
  );
}

export default function MissionsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <MissionsList />
    </Suspense>
  );
}
