'use client';

import {
  DEBTOR_COVERAGE_LABELS,
  DEMO_BANNER_TEXT,
  PROMISE_STATUS_LABELS,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
import { PromisesPanel } from '@/features/recovery/promises-panel';
import { ExportButton } from '@/features/exports/download';
import {
  PROMISE_TONE,
  formatCount,
  formatMoney,
  formatRate,
  useCoverage,
  useDebtors,
} from '@/features/recovery/api';

const day = (d: string) => d.slice(0, 10).split('-').reverse().join('/');

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-cecaw-gray-700 text-xs uppercase">{label}</p>
      <p className="text-cecaw-blue-900 mt-1 text-2xl font-bold">{value}</p>
      {hint && <p className="text-cecaw-gray-500 mt-1 text-xs">{hint}</p>}
    </Card>
  );
}

const COVERAGE_TONE = {
  CONTACTED: 'success',
  ATTEMPT_ONLY: 'warning',
  WITHOUT_ACTION: 'danger',
} as const;

function RecoveryView() {
  const params = useSearchParams();
  const { data: session } = useSession();
  const [tab, setTab] = useState<'debtors' | 'promises'>(
    params.get('tab') === 'promises' ? 'promises' : 'debtors',
  );
  const [agencyId, setAgencyId] = useState('');
  const [snapshotDate, setSnapshot] = useState('');
  const [coverageFilter, setCoverageFilter] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const filters = { agencyId: agencyId || undefined, snapshotDate: snapshotDate || undefined };
  const coverage = useCoverage(filters);
  const debtors = useDebtors({
    ...filters,
    coverage: coverageFilter || undefined,
    q: q || undefined,
    page,
    pageSize: 25,
  });
  const canPromises = can(session?.user.permissions ?? [], 'promise', 'read');
  const c = coverage.data;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title="Recouvrement"
        description="Couverture des débiteurs en impayé et promesses de paiement. Le module n’encaisse rien et ne modifie aucun solde : les données bancaires sont des imports en lecture seule."
        actions={
          can(session?.user.permissions ?? [], 'export', 'create') ? (
            <ExportButton
              kind="debtors"
              label="Exporter les débiteurs (CSV)"
              query={{
                agencyId: agencyId || undefined,
                snapshotDate: snapshotDate || undefined,
                coverage: coverageFilter || undefined,
              }}
            />
          ) : null
        }
      />
      <p className="bg-cecaw-yellow-50 text-status-warning rounded-md px-3 py-2 text-xs font-semibold">
        {DEMO_BANNER_TEXT}
      </p>

      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Select
          aria-label="Agence"
          value={agencyId}
          onChange={(e) => {
            setAgencyId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Toutes les agences de mon périmètre</option>
          {session?.user.agencyScope.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Snapshot"
          value={snapshotDate}
          onChange={(e) => {
            setSnapshot(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Snapshot le plus récent</option>
          {c?.availableSnapshots.map((s) => (
            <option key={s} value={s}>
              Arrêté du {day(s)}
            </option>
          ))}
        </Select>
        <p className="text-cecaw-gray-700 self-center text-xs">
          {c ? (
            <>
              Snapshot : {c.snapshotDate ? day(c.snapshotDate) : 'aucun'} · Période d’intervention :
              du {formatDateTimeDouala(c.period.from)} au {formatDateTimeDouala(c.period.to)} (
              {c.period.days} jours)
            </>
          ) : null}
        </p>
      </Card>

      {coverage.isPending ? (
        <Loading />
      ) : coverage.isError ? (
        <ErrorState error={coverage.error} />
      ) : (
        c && (
          <>
            <div className="grid gap-3 md:grid-cols-4" aria-label="Couverture des débiteurs">
              <Stat
                label="Débiteurs en impayé (P)"
                value={formatCount(c.population)}
                hint="Distincts, sur un seul snapshot"
              />
              <Stat
                label="Couverture par action (A / P)"
                value={formatRate(c.coverageRate)}
                hint={`${formatCount(c.withAction)} débiteurs avec au moins une intervention`}
              />
              <Stat
                label="Taux de contact (C / P)"
                value={formatRate(c.contactRate)}
                hint={`${formatCount(c.contacted)} débiteurs effectivement contactés`}
              />
              <Stat
                label="Débiteurs sans action (P − A)"
                value={formatCount(c.withoutAction)}
                hint={`${formatCount(c.attemptOnly)} avec tentative sans contact`}
              />
            </div>
            <Card>
              <CardHeader>
                <CardTitle>Par agence</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Couverture par agence</caption>
                  <thead className="text-cecaw-gray-700 text-left text-xs uppercase">
                    <tr>
                      <th className="py-1">Agence</th>
                      <th className="py-1">Débiteurs</th>
                      <th className="py-1">Avec action</th>
                      <th className="py-1">Contactés</th>
                      <th className="py-1">Sans action</th>
                      <th className="py-1">Couverture</th>
                      <th className="py-1">Contact</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.byAgency.map((a) => (
                      <tr key={a.agency.id} className="border-cecaw-gray-100 border-t">
                        <td className="py-1">{a.agency.name}</td>
                        <td className="py-1">{formatCount(a.population)}</td>
                        <td className="py-1">{formatCount(a.withAction)}</td>
                        <td className="py-1">{formatCount(a.contacted)}</td>
                        <td className="py-1">{formatCount(a.withoutAction)}</td>
                        <td className="py-1">{formatRate(a.coverageRate)}</td>
                        <td className="py-1">{formatRate(a.contactRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-cecaw-gray-500 mt-2 text-xs">
                  Source : {c.source}. Calculé le {formatDateTimeDouala(c.computedAt)}. Une
                  tentative sans contact compte dans A, pas dans C ; plusieurs visites ou crédits
                  d’un même débiteur ne le comptent qu’une fois.
                </p>
              </CardContent>
            </Card>
          </>
        )
      )}

      <div role="tablist" className="flex gap-2">
        {(['debtors', ...(canPromises ? (['promises'] as const) : [])] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold ${tab === t ? 'bg-cecaw-blue-900 text-white' : 'text-cecaw-blue-900 bg-white'}`}
          >
            {t === 'debtors' ? 'Débiteurs' : 'Promesses de paiement'}
          </button>
        ))}
      </div>

      {tab === 'promises' ? (
        <PromisesPanel
          {...(agencyId ? { agencyId } : {})}
          {...(params.get('status') ? { initialStatus: params.get('status')! } : {})}
        />
      ) : (
        <>
          <Card className="grid gap-3 p-4 md:grid-cols-3">
            <Select
              aria-label="Situation"
              value={coverageFilter}
              onChange={(e) => {
                setCoverageFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les débiteurs</option>
              <option value="WITH_ACTION">Avec action</option>
              <option value="CONTACTED">Contact effectif</option>
              <option value="ATTEMPT_ONLY">Tentative sans contact</option>
              <option value="WITHOUT_ACTION">Sans action</option>
            </Select>
            <Input
              aria-label="Rechercher un débiteur"
              placeholder="Nom ou identifiant source"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </Card>
          {debtors.isPending ? (
            <Loading />
          ) : debtors.isError ? (
            <ErrorState error={debtors.error} />
          ) : debtors.data.items.length === 0 ? (
            <EmptyState>Aucun débiteur ne correspond.</EmptyState>
          ) : (
            <>
              <Card className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Débiteurs</caption>
                  <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
                    <tr>
                      <th className="px-3 py-2">Débiteur</th>
                      <th className="px-3 py-2">Impayé</th>
                      <th className="px-3 py-2">Situation (période)</th>
                      <th className="px-3 py-2">Dernier contact</th>
                      <th className="px-3 py-2">Actions / promesses</th>
                      <th className="px-3 py-2">Prochaine intervention</th>
                    </tr>
                  </thead>
                  <tbody>
                    {debtors.data.items.map((d) => (
                      <tr key={d.clientId} className="border-cecaw-gray-100 border-t align-top">
                        <td className="px-3 py-2">
                          {d.displayName}
                          <div className="text-cecaw-gray-700 text-xs">
                            {d.sourceSystem} {d.sourceClientId} · {d.agency.name}
                          </div>
                          {d.responsibleAgent && (
                            <div className="text-cecaw-gray-500 text-xs">
                              Agent : {d.responsibleAgent}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {formatMoney(d.overdueAmount)}
                          <div className="text-cecaw-gray-700 text-xs">
                            {d.loans.length} crédit{d.loans.length > 1 ? 's' : ''} ·{' '}
                            {d.maxDaysPastDue} j de retard
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <Badge tone={COVERAGE_TONE[d.coverage]}>
                            {DEBTOR_COVERAGE_LABELS[d.coverage]}
                          </Badge>
                          <div className="text-cecaw-gray-700 mt-1 text-xs">
                            {d.interventions} intervention{d.interventions > 1 ? 's' : ''}
                            {d.lastIntervention ? `, dernière le ${day(d.lastIntervention)}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-xs">
                          {d.lastEffectiveContact ? day(d.lastEffectiveContact) : '—'}
                        </td>
                        <td className="px-3 py-2 text-xs">
                          {d.openActions} action{d.openActions > 1 ? 's' : ''} ouverte
                          {d.openActions > 1 ? 's' : ''}
                          {d.promises.latestStatus && (
                            <div className="mt-1">
                              <Badge tone={PROMISE_TONE[d.promises.latestStatus]}>
                                {PROMISE_STATUS_LABELS[d.promises.latestStatus]}
                              </Badge>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-xs">
                          {d.nextIntervention ? formatDateTimeDouala(d.nextIntervention) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
              <Pagination
                page={debtors.data.page}
                pageSize={debtors.data.pageSize}
                total={debtors.data.total}
                onPage={setPage}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function RecoveryPage() {
  return (
    <Suspense fallback={<Loading />}>
      <RecoveryView />
    </Suspense>
  );
}
