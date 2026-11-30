'use client';

import {
  ACTION_STATUSES,
  ACTION_STATUS_LABELS,
  ACTION_TYPES,
  ACTION_TYPE_LABELS,
  PRIORITY_LABELS,
  formatDateTimeDouala,
} from '@cecaw/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { ACTION_STATUS_TONE, useActions } from '@/features/actions/api';
import { useSession } from '@/features/auth/use-session';
import { ExportButton } from '@/features/exports/download';
import { can } from '@/lib/permissions';

function ActionsList() {
  const params = useSearchParams();
  const { data: session } = useSession();
  const canExport = can(session?.user.permissions ?? [], 'export', 'create');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [actionType, setType] = useState('');
  const [scope, setScope] = useState<'' | 'mine' | 'escalated'>('');
  const [page, setPage] = useState(1);
  const list = useActions({
    status,
    actionType,
    mine: scope === 'mine' ? true : undefined,
    escalated: scope === 'escalated' ? true : undefined,
    page,
    pageSize: 25,
  });
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        actions={
          canExport ? (
            <ExportButton kind="overdue-actions" label="Exporter les actions échues (CSV)" />
          ) : null
        }
        title="Actions à suivre"
        description="Actions consécutives aux missions et aux contre-vérifications de votre périmètre. Une action échue l’est par son échéance : elle n’est jamais réécrite."
      />
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Select
          aria-label="Statut"
          value={status}
          onChange={(e) => reset(setStatus)(e.target.value)}
        >
          <option value="">Tous statuts</option>
          {ACTION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ACTION_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Type"
          value={actionType}
          onChange={(e) => reset(setType)(e.target.value)}
        >
          <option value="">Tous types</option>
          {ACTION_TYPES.map((t) => (
            <option key={t} value={t}>
              {ACTION_TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filtre"
          value={scope}
          onChange={(e) => reset(setScope)(e.target.value as typeof scope)}
        >
          <option value="">Toutes les actions du périmètre</option>
          <option value="mine">Dont je suis responsable</option>
          <option value="escalated">Escaladées</option>
        </Select>
      </Card>
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} />
      ) : list.data.items.length === 0 ? (
        <EmptyState>Aucune action ne correspond.</EmptyState>
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Actions</caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Responsable</th>
                  <th className="px-3 py-2">Échéance</th>
                  <th className="px-3 py-2">Statut</th>
                  <th className="px-3 py-2">Origine</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((a) => (
                  <tr key={a.id} className="border-cecaw-gray-100 border-t align-top">
                    <td className="px-3 py-2">
                      <Link
                        href={`/actions/${a.id}`}
                        className="text-cecaw-blue-700 font-mono text-xs"
                      >
                        {a.reference}
                      </Link>
                      <div className="font-medium">{ACTION_TYPE_LABELS[a.actionType]}</div>
                      <div className="text-cecaw-gray-700 line-clamp-2 text-xs">
                        {a.description}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {a.assignedTo.name}
                      <div className="text-cecaw-gray-700 text-xs">{a.agency.name}</div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {formatDateTimeDouala(a.dueAt)}
                      {a.priority !== 'NORMAL' && (
                        <div>
                          <Badge tone={a.priority === 'URGENT' ? 'danger' : 'warning'}>
                            {PRIORITY_LABELS[a.priority]}
                          </Badge>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={ACTION_STATUS_TONE[a.status]}>
                        {ACTION_STATUS_LABELS[a.status]}
                      </Badge>
                      {a.escalatedAt && (
                        <div className="text-status-danger mt-1 text-xs">Escaladée</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {a.mission ? (
                        <Link href={`/missions/${a.mission.id}`} className="text-cecaw-blue-700">
                          {a.mission.reference}
                        </Link>
                      ) : (
                        '—'
                      )}
                      {a.clientLabel && <div>{a.clientLabel}</div>}
                      {a.fromReport && <div className="text-cecaw-gray-700">Issue du rapport</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pagination
            page={list.data.page}
            pageSize={list.data.pageSize}
            total={list.data.total}
            onPage={setPage}
          />
        </>
      )}
    </div>
  );
}

export default function ActionsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ActionsList />
    </Suspense>
  );
}
