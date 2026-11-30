'use client';

import { DEMO_BANNER_TEXT, type OverviewResponse, formatDateTimeDouala } from '@cecaw/shared';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/states';
import { AlertsPanel } from '@/features/actions/alerts-panel';
import { useSession } from '@/features/auth/use-session';
import { KpiCard } from '@/features/kpis/kpi-card';
import {
  DashboardFilters,
  Tile,
  shortDay,
  useDashboard,
  useDashboardFilters,
} from './dashboard-parts';
import { TrendChart } from './trend-chart';

/** Tableau de bord Direction (§4.30) : tout est calculé sur le périmètre de l'utilisateur. */
export function DirectionDashboard() {
  const f = useDashboardFilters();
  const { data: session } = useSession();
  const o = useDashboard<OverviewResponse>('/dashboard/overview', f.query);
  const names = new Map((session?.user.agencyScope ?? []).map((a) => [a.id, a.name]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="bg-cecaw-yellow-50 text-status-warning rounded-md px-3 py-1.5 text-xs font-semibold">
          {DEMO_BANNER_TEXT}
        </p>
        <nav className="flex gap-3 text-sm" aria-label="Autres tableaux de bord">
          <Link href="/dashboard/agencies" className="text-cecaw-blue-700 underline">
            Comparatif des agences
          </Link>
          <Link href="/dashboard/recovery" className="text-cecaw-blue-700 underline">
            Tableau de bord Recouvrement
          </Link>
          <Link href="/dashboard/kpis" className="text-cecaw-blue-700 underline">
            Tous les indicateurs
          </Link>
        </nav>
      </div>
      <DashboardFilters f={f} />
      {o.isPending ? (
        <Loading />
      ) : o.isError ? (
        <ErrorState error={o.error} />
      ) : (
        <>
          <section
            aria-label="Chiffres clés"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6"
          >
            {o.data.tiles.map((t) => (
              <Tile key={t.code} tile={t} />
            ))}
          </section>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardContent className="pt-4">
                <TrendChart
                  title="Évolution de l’activité (par jour)"
                  data={o.data.activity}
                  xKey="day"
                  xLabel="Jour"
                  formatX={shortDay}
                  series={[
                    { key: 'planned', label: 'Missions prévues' },
                    { key: 'done', label: 'Missions réalisées' },
                    { key: 'reports', label: 'Rapports reçus' },
                  ]}
                />
              </CardContent>
            </Card>
            <AlertsPanel />
          </div>
          <section aria-label="Indicateurs" className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {o.data.kpis.map((k) => (
              <KpiCard key={k.code} kpi={k} agencyNames={names} />
            ))}
          </section>
          <p className="text-cecaw-gray-500 text-xs">
            Source : {o.data.source}. Période du {formatDateTimeDouala(o.data.period.from)} au{' '}
            {formatDateTimeDouala(o.data.period.to)}. Calculé le{' '}
            {formatDateTimeDouala(o.data.refreshedAt)}. Les tuiles « à ce jour » décrivent la
            situation actuelle, indépendamment de la période.
          </p>
        </>
      )}
    </div>
  );
}
