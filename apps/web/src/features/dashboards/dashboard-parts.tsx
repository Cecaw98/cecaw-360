'use client';
import { useAnalysisStart } from '@/features/settings/use-business-defaults';

import {
  type DashboardTile,
  KPI_STATUS_LABELS,
  doualaDayKey,
  doualaLocalToIso,
} from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSession } from '@/features/auth/use-session';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Filtres communs des tableaux de bord : période (jours de Douala) et agence du périmètre. */
export function useDashboardFilters() {
  const today = doualaDayKey(new Date());
  const [fromDay, setFromDay] = useAnalysisStart(today);
  const [toDay, setToDay] = useState(today);
  const [agencyId, setAgencyId] = useState('');
  const query = {
    from: doualaLocalToIso(fromDay, '00:00'),
    to: doualaLocalToIso(addDays(toDay, 1), '00:00'),
    ...(agencyId ? { agencyId } : {}),
  };
  return { fromDay, setFromDay, toDay, setToDay, agencyId, setAgencyId, query };
}

export function DashboardFilters({ f }: { f: ReturnType<typeof useDashboardFilters> }) {
  const { data: session } = useSession();
  return (
    <Card className="grid gap-3 p-4 md:grid-cols-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor="db-from">Du</Label>
        <Input
          id="db-from"
          type="date"
          value={f.fromDay}
          onChange={(e) => f.setFromDay(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="db-to">Au (inclus)</Label>
        <Input
          id="db-to"
          type="date"
          value={f.toDay}
          onChange={(e) => f.setToDay(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="db-agency">Agence</Label>
        <Select id="db-agency" value={f.agencyId} onChange={(e) => f.setAgencyId(e.target.value)}>
          <option value="">Tout mon périmètre</option>
          {session?.user.agencyScope.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      </div>
    </Card>
  );
}

export function useDashboard<T>(path: string, query: Record<string, string>) {
  return useQuery({
    queryKey: ['dashboard', path, query],
    queryFn: () => api.request<T>(`${path}${toQuery(query)}`),
    placeholderData: (p) => p,
  });
}

/** Tuile : chiffre, base (période ou à ce jour), lien vers la liste détaillée. */
export function Tile({ tile }: { tile: DashboardTile }) {
  const value =
    tile.status !== 'OK' || tile.value === null
      ? KPI_STATUS_LABELS[tile.status]
      : tile.unit === 'PERCENT'
        ? `${tile.value.toLocaleString('fr-FR')} %`
        : tile.value.toLocaleString('fr-FR');
  const body = (
    <>
      <p className="text-cecaw-gray-700 text-xs">{tile.label}</p>
      <p
        className={`mt-1 font-bold ${tile.status === 'OK' ? 'text-cecaw-blue-900 text-2xl' : 'text-status-warning text-sm'}`}
      >
        {value}
      </p>
      <p className="text-cecaw-gray-500 mt-1 text-[11px]">
        {tile.basis === 'PERIOD' ? 'Sur la période' : 'À ce jour'}
      </p>
    </>
  );
  return tile.detailPath ? (
    <Link
      href={tile.detailPath}
      aria-label={`${tile.label} : ${value}`}
      className="border-cecaw-gray-300 hover:bg-cecaw-blue-50 rounded-lg border bg-white p-4"
    >
      {body}
    </Link>
  ) : (
    <div className="border-cecaw-gray-300 rounded-lg border bg-white p-4">{body}</div>
  );
}

export const shortDay = (iso: string) =>
  iso.slice(0, 10).split('-').reverse().slice(0, 2).join('/');
