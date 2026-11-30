'use client';

import {
  KPI_STATUS_LABELS,
  PROVISIONAL_THRESHOLD_NOTICE,
  type KpiResult,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';

export function useKpis(q: Record<string, string | string[] | undefined>) {
  return useQuery({
    queryKey: ['kpis', q],
    queryFn: () => api.request<{ items: KpiResult[] }>(`/dashboard/kpis${toQuery(q)}`),
    placeholderData: (p) => p,
  });
}

/** Valeur affichée : jamais « 0 % » pour une donnée absente ou un dénominateur nul (règle 8). */
export function kpiDisplay(k: KpiResult): string {
  if (k.status !== 'OK' || k.value === null) return KPI_STATUS_LABELS[k.status];
  return k.unit === 'PERCENT'
    ? `${k.value.toLocaleString('fr-FR')} %`
    : k.value.toLocaleString('fr-FR');
}

const day = (iso: string) => formatDateTimeDouala(iso);

/** Carte KPI (§4.28) : nom, valeur, formule, numérateur, dénominateur, période, périmètre, source. */
export function KpiCard({
  kpi,
  agencyNames,
}: {
  kpi: KpiResult;
  agencyNames?: Map<string, string>;
}) {
  const ok = kpi.status === 'OK';
  const scope =
    kpi.scope.agencyIds.length === 1 && agencyNames?.get(kpi.scope.agencyIds[0]!)
      ? agencyNames.get(kpi.scope.agencyIds[0]!)
      : `${kpi.scope.agencyIds.length} agence${kpi.scope.agencyIds.length > 1 ? 's' : ''}`;
  return (
    <Card className="flex flex-col gap-2 p-4" aria-label={`${kpi.code} — ${kpi.name}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-cecaw-gray-500 font-mono text-xs">{kpi.code}</p>
          <h3 className="text-cecaw-blue-900 text-sm font-semibold">{kpi.name}</h3>
        </div>
        <p
          className={`text-right font-bold ${ok ? 'text-cecaw-blue-900 text-2xl' : 'text-status-warning text-sm'}`}
        >
          {kpiDisplay(kpi)}
        </p>
      </div>
      <p className="text-cecaw-gray-700 text-xs">{kpi.formula}</p>
      <dl className="text-cecaw-gray-700 grid grid-cols-2 gap-x-2 text-xs">
        <dt>Numérateur</dt>
        <dd className="text-right">{kpi.numerator ?? '—'}</dd>
        <dt>Dénominateur</dt>
        <dd className="text-right">{kpi.denominator ?? '—'}</dd>
        <dt>Période</dt>
        <dd className="text-right">
          {day(kpi.period.from)} → {day(kpi.period.to)}
        </dd>
        {kpi.snapshotDate && (
          <>
            <dt>Snapshot</dt>
            <dd className="text-right">{kpi.snapshotDate.split('-').reverse().join('/')}</dd>
          </>
        )}
        <dt>Périmètre</dt>
        <dd className="text-right">{scope}</dd>
      </dl>
      {kpi.parameters.length > 0 && (
        <p className="text-status-warning text-xs">
          {kpi.parameters.map((p) => `${p.code} = ${p.value}`).join(' ; ')}.{' '}
          {kpi.parameters.some((p) => p.provisional) && PROVISIONAL_THRESHOLD_NOTICE}
        </p>
      )}
      {kpi.explanation && <p className="text-cecaw-gray-700 text-xs">{kpi.explanation}</p>}
      <p className="text-cecaw-gray-500 mt-auto text-[11px]">
        Source : {kpi.source}. Actualisé le {day(kpi.refreshedAt)}.
      </p>
      <Link href={kpi.detailPath} className="text-cecaw-blue-700 text-xs underline">
        Voir la liste détaillée
      </Link>
    </Card>
  );
}

export function useKpiQuery(filters: Record<string, string>) {
  const q: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(filters)) if (v) q[k] = v;
  return useKpis(q);
}
