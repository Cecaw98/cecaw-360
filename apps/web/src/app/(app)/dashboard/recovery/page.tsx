'use client';

import {
  DEMO_BANNER_TEXT,
  KPI_STATUS_LABELS,
  PROMISE_STATUSES,
  PROMISE_STATUS_LABELS,
  type RecoveryDashboard,
  formatDateTimeDouala,
} from '@cecaw/shared';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useSession } from '@/features/auth/use-session';
import {
  DashboardFilters,
  shortDay,
  useDashboard,
  useDashboardFilters,
} from '@/features/dashboards/dashboard-parts';
import { TrendChart } from '@/features/dashboards/trend-chart';
import { KpiCard } from '@/features/kpis/kpi-card';
import { PROMISE_TONE } from '@/features/recovery/api';

const pct = (v: number | null, state: string) =>
  state === 'OK' && v !== null
    ? `${v.toLocaleString('fr-FR')} %`
    : KPI_STATUS_LABELS[state as keyof typeof KPI_STATUS_LABELS];
const count = (v: number | null) =>
  v === null ? KPI_STATUS_LABELS.DONNEES_NON_DISPONIBLES : v.toLocaleString('fr-FR');

/** Tableau de bord Recouvrement (§4.31) : couverture en distinct, promesses, répartitions, tendance. */
export default function RecoveryDashboardPage() {
  const f = useDashboardFilters();
  const { data: session } = useSession();
  const r = useDashboard<RecoveryDashboard>('/dashboard/recovery', f.query);
  const names = new Map((session?.user.agencyScope ?? []).map((a) => [a.id, a.name]));

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title="Tableau de bord Recouvrement"
        description="Débiteurs du snapshot, interventions et promesses de la période. Aucun encaissement : une promesse n’est jamais un paiement."
        actions={
          <Link href="/recovery" className="text-cecaw-blue-700 text-sm underline">
            Liste des débiteurs
          </Link>
        }
      />
      <p className="bg-cecaw-yellow-50 text-status-warning rounded-md px-3 py-1.5 text-xs font-semibold">
        {DEMO_BANNER_TEXT}
      </p>
      <DashboardFilters f={f} />
      {r.isPending ? (
        <Loading />
      ) : r.isError ? (
        <ErrorState error={r.error} />
      ) : (
        <>
          <p className="text-cecaw-gray-700 text-sm">
            Snapshot :{' '}
            {r.data.snapshotDate ? r.data.snapshotDate.split('-').reverse().join('/') : 'aucun'} ·
            Période d’intervention : du {formatDateTimeDouala(r.data.period.from)} au{' '}
            {formatDateTimeDouala(r.data.period.to)}
          </p>
          <section
            aria-label="Couverture des débiteurs"
            className="grid gap-3 md:grid-cols-2 xl:grid-cols-4"
          >
            {r.data.kpis.map((k) => (
              <KpiCard key={k.code} kpi={k} agencyNames={names} />
            ))}
          </section>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardContent className="pt-4">
                <TrendChart
                  title="Tendance sur la période (par semaine)"
                  data={r.data.trend}
                  xKey="weekStart"
                  xLabel="Semaine du"
                  formatX={(v) => shortDay(formatIsoDouala(v))}
                  series={[
                    { key: 'interventions', label: 'Interventions' },
                    { key: 'debtorsVisited', label: 'Débiteurs visités' },
                    { key: 'debtorsContacted', label: 'Débiteurs contactés' },
                  ]}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Promesses de paiement</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-sm">
                <p>
                  Enregistrées sur la période :{' '}
                  <span className="font-semibold">{r.data.promises.recordedInPeriod}</span>
                </p>
                <ul className="flex flex-col gap-1">
                  {PROMISE_STATUSES.map((s) => (
                    <li key={s} className="flex items-center justify-between">
                      <Badge tone={PROMISE_TONE[s]}>{PROMISE_STATUS_LABELS[s]}</Badge>
                      <span>{r.data.promises.byStatus[s]}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/recovery?tab=promises&status=PENDING_VERIFICATION"
                  className="border-cecaw-gray-300 hover:bg-cecaw-blue-50 mt-2 rounded-md border p-2"
                >
                  Promesses échues à vérifier (à ce jour) :{' '}
                  <span className="text-status-danger font-bold">
                    {r.data.promises.pendingVerification}
                  </span>
                </Link>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Répartition par agence</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Couverture par agence</caption>
                <thead className="text-cecaw-gray-700 text-left text-xs uppercase">
                  <tr>
                    <th className="py-1">Agence</th>
                    <th className="py-1 text-right">Débiteurs</th>
                    <th className="py-1 text-right">Avec action</th>
                    <th className="py-1 text-right">Contactés</th>
                    <th className="py-1 text-right">Sans action</th>
                    <th className="py-1 text-right">Couverture</th>
                    <th className="py-1 text-right">Contact</th>
                  </tr>
                </thead>
                <tbody>
                  {r.data.byAgency.map((a) => (
                    <tr key={a.agency.id} className="border-cecaw-gray-100 border-t">
                      <td className="py-1">{a.agency.name}</td>
                      <td className="py-1 text-right">{count(a.population)}</td>
                      <td className="py-1 text-right">{count(a.withAction)}</td>
                      <td className="py-1 text-right">{count(a.contacted)}</td>
                      <td className="py-1 text-right">{count(a.withoutAction)}</td>
                      <td className="py-1 text-right">{pct(a.coverageRate, a.state)}</td>
                      <td className="py-1 text-right">{pct(a.contactRate, a.state)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Répartition par agent</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {r.data.byAgent.length === 0 ? (
                <p className="text-cecaw-gray-700 text-sm">Aucune intervention sur la période.</p>
              ) : (
                <table className="w-full text-sm">
                  <caption className="sr-only">Interventions par agent</caption>
                  <thead className="text-cecaw-gray-700 text-left text-xs uppercase">
                    <tr>
                      <th className="py-1">Agent</th>
                      <th className="py-1 text-right">Interventions</th>
                      <th className="py-1 text-right">Débiteurs avec action</th>
                      <th className="py-1 text-right">Débiteurs contactés</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.data.byAgent.map((a) => (
                      <tr key={a.agent.id} className="border-cecaw-gray-100 border-t">
                        <td className="py-1">
                          {a.agent.name}{' '}
                          <span className="text-cecaw-gray-500 text-xs">
                            {a.agent.employeeCode}
                          </span>
                        </td>
                        <td className="py-1 text-right">{a.interventions}</td>
                        <td className="py-1 text-right">{a.debtorsWithAction}</td>
                        <td className="py-1 text-right">{a.debtorsContacted}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="text-cecaw-gray-500 mt-2 text-xs">
                Un débiteur visité par deux agents compte pour chacun : les lignes ne s’additionnent
                pas. Le total du périmètre est celui des indicateurs ci-dessus, en distinct.
              </p>
            </CardContent>
          </Card>
          <p className="text-cecaw-gray-500 text-xs">
            Source : {r.data.source}. Calculé le {formatDateTimeDouala(r.data.refreshedAt)}.
          </p>
        </>
      )}
    </div>
  );
}

/** Début de semaine (instant UTC) affiché en jour de Douala. */
function formatIsoDouala(iso: string) {
  return new Date(Date.parse(iso) + 3_600_000).toISOString();
}
