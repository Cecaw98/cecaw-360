'use client';
import {
  MISSION_STATUS_LABELS,
  PRIORITY_LABELS,
  MISSION_DOMAINS,
  formatDateTimeDouala,
  type MissionStatus,
  type MissionBoardStats,
} from '@cecaw/shared';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/form-controls';
import { Pagination } from '@/components/ui/pagination';
import { PageHeader, ErrorState, Loading } from '@/components/ui/states';
import { Alert } from '@/components/ui/alert';
import { useMissions, toQuery } from '@/features/missions/api';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
import { api } from '@/lib/api';
const DOMAINS: Record<string, string> = {
  PROSPECTION: 'Prospection',
  CREDIT: 'Crédit',
  RECOVERY: 'Recouvrement',
  GUARANTEE: 'Garanties',
  MOBILE_SAVINGS: 'Épargne mobile',
  CONTROL: 'Contrôle',
};
const GROUPS: { label: string; statuses: MissionStatus[]; tone: string }[] = [
  {
    label: 'À organiser',
    statuses: ['DRAFT', 'PLANNED', 'DECLARED', 'POSTPONED'],
    tone: 'border-cecaw-gray-300 bg-cecaw-gray-100',
  },
  {
    label: 'Affectées / acceptées',
    statuses: ['ASSIGNED', 'ACCEPTED'],
    tone: 'border-blue-300 bg-blue-50/50',
  },
  { label: 'En cours', statuses: ['IN_PROGRESS'], tone: 'border-amber-300 bg-amber-50/50' },
  { label: 'À valider', statuses: ['REPORT_SUBMITTED'], tone: 'border-violet-300 bg-violet-50/50' },
  {
    label: 'Clôturées / annulées',
    statuses: ['CLOSED', 'CANCELLED'],
    tone: 'border-emerald-300 bg-emerald-50/50',
  },
];
function Column({
  group,
  filters,
}: {
  group: (typeof GROUPS)[number];
  filters: Record<string, string>;
}) {
  const [page, setPage] = useState(1);
  const query = useMissions({
    ...filters,
    status: group.statuses,
    page,
    pageSize: 20,
    sort: 'scheduledStartAt:desc',
  });
  return (
    <section
      className={`min-w-0 rounded-xl border p-2 [&_nav]:flex-wrap [&_nav]:gap-2 ${group.tone}`}
      aria-label={group.label}
    >
      <h2 className="mb-3 flex justify-between text-sm font-semibold text-cecaw-blue-900">
        <span>{group.label}</span>
        <span>{query.isSuccess ? query.data.total : '…'}</span>
      </h2>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorState error={query.error} />
      ) : (
        <div className="flex flex-col gap-3">
          {query.data.items.map((m) => (
            <Card className="p-3" key={m.id}>
              <Link
                className="font-semibold text-cecaw-blue-900 hover:underline"
                href={`/missions/${m.id}`}
              >
                {m.reference} — {m.title}
              </Link>
              <p className="mt-2 text-xs">{m.missionType.name}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                <span className="rounded bg-cecaw-blue-50 px-2 py-1 text-xs">
                  {MISSION_STATUS_LABELS[m.status]}
                </span>
                <span className="rounded bg-white px-2 py-1 text-xs">
                  {PRIORITY_LABELS[m.priority]}
                </span>
              </div>
              <p className="mt-2 text-xs">{m.agency.name}</p>
              <p className="mt-1 text-xs">
                Responsable :{' '}
                {m.assignedTo
                  ? `${m.assignedTo.firstName} ${m.assignedTo.lastName}`
                  : 'Non affectée'}
              </p>
              {m.scheduledStartAt && (
                <p className="mt-1 text-xs">{formatDateTimeDouala(m.scheduledStartAt)}</p>
              )}
              {m.late && <p className="mt-1 text-sm font-semibold text-status-danger">En retard</p>}
              <Link
                className="mt-3 inline-flex min-h-9 items-center rounded-md border bg-white px-3 text-sm text-cecaw-blue-900"
                href={`/missions/${m.id}`}
              >
                Ouvrir et traiter
              </Link>
            </Card>
          ))}
          {!query.data.items.length && (
            <p className="py-4 text-sm text-cecaw-gray-700">Aucune mission.</p>
          )}
          <Pagination page={page} pageSize={20} total={query.data.total} onPage={setPage} />
        </div>
      )}
    </section>
  );
}
export default function MissionBoardPage() {
  const { data } = useSession();
  const [q, setQ] = useState('');
  const [agencyId, setAgency] = useState('');
  const [priority, setPriority] = useState('');
  const [domain, setDomain] = useState('');
  const read = can(data?.user.permissions ?? [], 'mission', 'read');
  const filters = { q, agencyId, priority, domain };
  const stats = useQuery({
    queryKey: ['mission-board-stats', filters],
    enabled: read,
    queryFn: () => api.request<MissionBoardStats>(`/missions/board-stats${toQuery(filters)}`),
  });
  if (!read) return <Alert tone="danger">Vous n’avez pas accès aux missions.</Alert>;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title="Suivi des missions"
        description="Pilotage des missions terrain : progression, priorités, agences et domaines métier."
        actions={
          <Link
            className="rounded-md border bg-white px-4 py-2 text-sm text-cecaw-blue-900"
            href="/missions"
          >
            Vue liste
          </Link>
        }
      />
      {stats.isError ? (
        <ErrorState error={stats.error} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: 'Progression de la sélection',
              value:
                stats.data?.progress === null ? '—' : stats.data ? `${stats.data.progress} %` : '…',
              detail: stats.data
                ? `${stats.data.closed} mission(s) clôturée(s) · hors annulations`
                : 'Chargement',
              tone: 'border-cecaw-blue-300 bg-cecaw-blue-50',
            },
            {
              label: 'Missions de la sélection',
              value: stats.data?.total ?? '…',
              detail: 'Tous les statuts, annulations comprises',
              tone: 'border-cecaw-gray-300 bg-white',
            },
            {
              label: 'En cours / à valider',
              value: stats.data?.working ?? '…',
              detail: 'Exécution et rapports soumis',
              tone: 'border-amber-300 bg-amber-50',
            },
            {
              label: 'En retard',
              value: stats.data?.late ?? '…',
              detail: 'Échéance dépassée, mission encore active',
              tone: 'border-red-300 bg-red-50',
            },
          ].map((c) => (
            <div key={c.label} className={`rounded-xl border p-4 ${c.tone}`}>
              <p className="text-xs text-cecaw-gray-700">{c.label}</p>
              <p className="mt-2 text-2xl font-bold text-cecaw-blue-900">{c.value}</p>
              <p className="mt-2 text-xs text-cecaw-gray-700">{c.detail}</p>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Input
          className="min-w-0 flex-1"
          aria-label="Rechercher une mission"
          placeholder="Référence ou objet de la mission…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          className="w-auto"
          aria-label="Priorité"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
        >
          <option value="">Toutes priorités</option>
          {Object.entries(PRIORITY_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select
          className="w-auto"
          aria-label="Agence"
          value={agencyId}
          onChange={(e) => setAgency(e.target.value)}
        >
          <option value="">Toutes mes agences</option>
          {data?.user.agencyScope.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-2 text-xs text-cecaw-gray-700">DOMAINE</span>
        {['', ...MISSION_DOMAINS].map((d) => (
          <button
            key={d}
            aria-pressed={domain === d}
            onClick={() => setDomain(d)}
            className={`min-h-9 rounded-full border border-cecaw-blue-900 px-3 text-xs ${domain === d ? 'bg-cecaw-blue-900 text-white' : 'bg-white text-cecaw-blue-900'}`}
          >
            {DOMAINS[d] ?? 'Tous'}
          </button>
        ))}
        <span className="ml-auto text-xs text-cecaw-gray-700">
          {stats.data ? `${stats.data.total} mission(s) affichée(s)` : 'Chargement…'}
        </span>
      </div>
      <div
        className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-5"
        role="region"
        aria-label="Suivi des missions par statut"
      >
        {GROUPS.map((g) => (
          <Column key={`${g.label}:${JSON.stringify(filters)}`} group={g} filters={filters} />
        ))}
      </div>
    </div>
  );
}
