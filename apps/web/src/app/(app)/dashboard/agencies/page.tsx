'use client';

import {
  type AgenciesDashboard,
  DEMO_BANNER_TEXT,
  KPI_DEFINITIONS,
  type KpiCode,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { Card } from '@/components/ui/card';
import { ErrorState, Loading, PageHeader } from '@/components/ui/states';
import {
  DashboardFilters,
  useDashboard,
  useDashboardFilters,
} from '@/features/dashboards/dashboard-parts';
import { kpiDisplay } from '@/features/kpis/kpi-card';
import { ExportButton } from '@/features/exports/download';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';

const CODES: KpiCode[] = ['K01', 'K02', 'K03', 'K05', 'K06', 'K07', 'K10'];

/** Comparatif des agences du périmètre : mêmes indicateurs, une ligne par agence. */
export default function AgenciesDashboardPage() {
  const f = useDashboardFilters();
  const d = useDashboard<AgenciesDashboard>('/dashboard/agencies', f.query);
  const { data: session } = useSession();
  const canExport = can(session?.user.permissions ?? [], 'export', 'create');

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title="Comparatif des agences"
        description="Indicateurs par agence de votre périmètre, sur la même période. Une valeur absente n’est jamais remplacée par zéro."
        actions={
          canExport ? (
            <div className="flex gap-2">
              <ExportButton kind="agency-results" format="csv" query={f.query} />
              <ExportButton kind="agency-results" format="pdf" query={f.query} />
            </div>
          ) : null
        }
      />
      <p className="bg-cecaw-yellow-50 text-status-warning rounded-md px-3 py-1.5 text-xs font-semibold">
        {DEMO_BANNER_TEXT}
      </p>
      <DashboardFilters f={f} />
      {d.isPending ? (
        <Loading />
      ) : d.isError ? (
        <ErrorState error={d.error} />
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Indicateurs par agence</caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs">
                <tr>
                  <th className="px-3 py-2">Agence</th>
                  {CODES.map((c) => (
                    <th key={c} className="px-3 py-2 text-right" title={KPI_DEFINITIONS[c].formula}>
                      <span className="font-mono">{c}</span>
                      <div className="font-normal normal-case">{KPI_DEFINITIONS[c].name}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.data.rows.map((r) => (
                  <tr key={r.agency.id} className="border-cecaw-gray-100 border-t">
                    <td className="px-3 py-2">
                      {r.agency.name}
                      <div className="text-cecaw-gray-500 text-xs">{r.agency.regionName}</div>
                    </td>
                    {CODES.map((c) => {
                      const k = r.kpis.find((x) => x.code === c);
                      return (
                        <td
                          key={c}
                          className={`px-3 py-2 text-right ${k?.status === 'OK' ? '' : 'text-status-warning text-xs'}`}
                          title={k ? `${k.numerator ?? '—'} / ${k.denominator ?? '—'}` : ''}
                        >
                          {k ? kpiDisplay(k) : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <p className="text-cecaw-gray-500 text-xs">
            Source : {d.data.source}. Période du {formatDateTimeDouala(d.data.period.from)} au{' '}
            {formatDateTimeDouala(d.data.period.to)}. Calculé le{' '}
            {formatDateTimeDouala(d.data.refreshedAt)}. Le détail d’un indicateur (formule,
            numérateur, dénominateur) s’affiche au survol et dans « Indicateurs ».
          </p>
        </>
      )}
    </div>
  );
}
