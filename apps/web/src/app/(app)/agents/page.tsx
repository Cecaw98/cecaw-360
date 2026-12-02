'use client';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';

import { ROLE_LABELS, type RoleCode, doualaDayKey, doualaLocalToIso } from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';

interface WorkloadItem {
  id: string;
  employeeCode: string;
  name: string;
  agency: { id: string; code: string; name: string };
  roles: RoleCode[];
  counts: Record<'total' | 'planned' | 'done' | 'postponed' | 'cancelled' | 'late', number>;
}

const PERIODS = {
  '7': '7 derniers jours',
  '30': '30 derniers jours',
  next7: '7 prochains jours',
} as const;

export default function AgentsPage() {
  const { data: session } = useSession();
  const [period, setPeriod] = useState<keyof typeof PERIODS>('30');
  const today = doualaDayKey(new Date());
  const shift = (n: number) =>
    new Date(new Date(`${today}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
  const [fromDay, toDay] =
    period === 'next7' ? [today, shift(7)] : [shift(-Number(period)), shift(1)];
  const from = doualaLocalToIso(fromDay, '00:00');
  const to = doualaLocalToIso(toDay, '00:00');
  const workload = useQuery({
    queryKey: ['workload', from, to],
    queryFn: () => api.request<{ items: WorkloadItem[] }>(`/agents${toQuery({ from, to })}`),
  });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader
        title="Agents"
        description="Charge et réalisation des agents terrain et recouvrement de votre périmètre."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {can(session?.user.permissions ?? [], 'user', 'manage') && (
              <Link
                className="rounded-md border bg-white px-3 py-2 text-sm text-cecaw-blue-900"
                href="/agents/new"
              >
                Nouvel agent
              </Link>
            )}
            <Select
              aria-label="Période"
              value={period}
              onChange={(e) => setPeriod(e.target.value as keyof typeof PERIODS)}
              className="w-52"
            >
              {Object.entries(PERIODS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      {workload.isPending ? (
        <Loading />
      ) : workload.isError ? (
        <ErrorState error={workload.error} />
      ) : workload.data.items.length === 0 ? (
        <EmptyState>Aucun agent dans votre périmètre.</EmptyState>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Charge des agents</caption>
            <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
              <tr>
                <th className="px-3 py-2">Agent</th>
                <th className="px-3 py-2">Agence</th>
                <th className="px-3 py-2 text-right">Missions</th>
                <th className="px-3 py-2 text-right">Réalisées</th>
                <th className="px-3 py-2 text-right">Prévues</th>
                <th className="px-3 py-2 text-right">En retard</th>
                <th className="px-3 py-2 text-right">Reportées</th>
                <th className="px-3 py-2 text-right">Annulées</th>
              </tr>
            </thead>
            <tbody>
              {workload.data.items.map((a) => (
                <tr key={a.id} className="border-cecaw-gray-100 border-t">
                  <td className="px-3 py-2">
                    <Link
                      href={`/missions?${new URLSearchParams({ from, to, agentId: a.id }).toString()}`}
                      className="font-medium"
                    >
                      {a.name}
                    </Link>
                    <div className="text-cecaw-gray-500 text-xs">
                      {a.employeeCode} · {a.roles.map((r) => ROLE_LABELS[r]).join(', ')}
                    </div>
                  </td>
                  <td className="px-3 py-2">{a.agency.name}</td>
                  <td className="px-3 py-2 text-right font-semibold">{a.counts.total}</td>
                  <td className="text-status-success px-3 py-2 text-right">{a.counts.done}</td>
                  <td className="px-3 py-2 text-right">{a.counts.planned}</td>
                  <td
                    className={`px-3 py-2 text-right ${a.counts.late > 0 ? 'text-status-danger font-semibold' : ''}`}
                  >
                    {a.counts.late}
                  </td>
                  <td className="px-3 py-2 text-right">{a.counts.postponed}</td>
                  <td className="px-3 py-2 text-right">{a.counts.cancelled}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
