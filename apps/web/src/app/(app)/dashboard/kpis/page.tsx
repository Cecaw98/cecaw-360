'use client';
import { useAnalysisStart } from '@/features/settings/use-business-defaults';

import {
  DEMO_BANNER_TEXT,
  DOMAIN_LABELS,
  MISSION_DOMAINS,
  doualaDayKey,
  doualaLocalToIso,
  doualaMonthPeriod,
} from '@cecaw/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useSession } from '@/features/auth/use-session';
import { KpiCard, useKpiQuery } from '@/features/kpis/kpi-card';
import { SupervisionObjectives } from '@/features/kpis/supervision-objectives';
import { KpiPivot } from '@/features/kpis/kpi-pivot';
import { useAssignableAgents, useMissionTypes } from '@/features/missions/api';

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const validMonth = /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/;

/** Les dix indicateurs (§4.27), filtrables (§4.29) et toujours restreints au périmètre. */
export default function KpisPage() {
  const { data: session } = useSession();
  const today = doualaDayKey(new Date());
  const [fromDay, setFromDay] = useAnalysisStart(today);
  const [toDay, setToDay] = useState(today);
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [agencyId, setAgencyId] = useState('');
  const [agentId, setAgentId] = useState('');
  const [missionTypeId, setMissionTypeId] = useState('');
  const [domain, setDomain] = useState('');
  const types = useMissionTypes();
  const agents = useAssignableAgents(agencyId || undefined);
  const [view, setView] = useState<'cards' | 'pivot' | 'monthly'>('cards');
  const monthlyPeriod = doualaMonthPeriod(month);
  const filters = {
    from:
      view === 'monthly' ? monthlyPeriod.from : doualaLocalToIso(fromDay, '00:00'),
    to:
      view === 'monthly' ? monthlyPeriod.to : doualaLocalToIso(addDays(toDay, 1), '00:00'),
    agencyId,
    agentId,
    missionTypeId,
    domain,
  };
  const kpis = useKpiQuery(filters);
  const activeFilters = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  const names = new Map((session?.user.agencyScope ?? []).map((a) => [a.id, a.name]));

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title={view === 'monthly' ? 'Rapport mensuel' : 'Indicateurs'}
        description={
          view === 'monthly'
            ? `Synthèse des KPI K01 à K10 pour le mois civil ${month}, en heure locale Africa/Douala.`
            : 'K01 à K10 calculés depuis la base à chaque consultation, sur votre seul périmètre. Une donnée absente n’est jamais remplacée par zéro.'
        }
      />
      <p className="bg-cecaw-yellow-50 text-status-warning rounded-md px-3 py-2 text-xs font-semibold">
        {DEMO_BANNER_TEXT}
      </p>
      <Card className="grid gap-3 p-4 md:grid-cols-3 lg:grid-cols-6">
        {view === 'monthly' ? (
          <div className="flex flex-col gap-1">
            <Label htmlFor="kpi-month">Mois du rapport</Label>
            <Input
              id="kpi-month"
              type="month"
              value={month}
              onChange={(e) => {
                if (validMonth.test(e.target.value)) setMonth(e.target.value);
              }}
            />
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="kpi-from">Du</Label>
              <Input
                id="kpi-from"
                type="date"
                value={fromDay}
                onChange={(e) => setFromDay(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="kpi-to">Au (inclus)</Label>
              <Input
                id="kpi-to"
                type="date"
                value={toDay}
                onChange={(e) => setToDay(e.target.value)}
              />
            </div>
          </>
        )}
        <div className="flex flex-col gap-1">
          <Label htmlFor="kpi-agency">Agence</Label>
          <Select
            id="kpi-agency"
            value={agencyId}
            onChange={(e) => {
              setAgencyId(e.target.value);
              setAgentId('');
            }}
          >
            <option value="">Tout mon périmètre</option>
            {session?.user.agencyScope.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="kpi-agent">Agent</Label>
          <Select
            id="kpi-agent"
            value={agentId}
            disabled={!agencyId}
            onChange={(e) => setAgentId(e.target.value)}
          >
            <option value="">{agencyId ? 'Tous les agents' : 'Choisir une agence'}</option>
            {agents.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.firstName} {a.lastName} ({a.employeeCode})
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="kpi-type">Type de mission</Label>
          <Select
            id="kpi-type"
            value={missionTypeId}
            onChange={(e) => setMissionTypeId(e.target.value)}
          >
            <option value="">Tous types</option>
            {types.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="kpi-domain">Domaine</Label>
          <Select id="kpi-domain" value={domain} onChange={(e) => setDomain(e.target.value)}>
            <option value="">Tous domaines</option>
            {MISSION_DOMAINS.map((d) => (
              <option key={d} value={d}>
                {DOMAIN_LABELS[d]}
              </option>
            ))}
          </Select>
        </div>
      </Card>
      <div className="flex gap-2" role="group" aria-label="Présentation des indicateurs">
        {(
          [
            ['cards', 'Fiches'],
            ['pivot', 'Tableau croisé'],
            ['monthly', 'Rapport mensuel'],
          ] as const
        ).map(([v, label]) => (
          <Button
            key={v}
            type="button"
            size="sm"
            variant={view === v ? 'primary' : 'secondary'}
            aria-pressed={view === v}
            onClick={() => setView(v)}
          >
            {label}
          </Button>
        ))}
      </div>
      {view === 'pivot' ? (
        <KpiPivot filters={activeFilters} />
      ) : kpis.isPending ? (
        <Loading />
      ) : kpis.isError ? (
        <ErrorState error={kpis.error} />
      ) : (
        <div
          className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"
          aria-label={view === 'monthly' ? 'Rapport mensuel — indicateurs' : 'Indicateurs'}
        >
          {kpis.data.items.map((k) => (
            <KpiCard key={k.code} kpi={k} agencyNames={names} />
          ))}
        </div>
      )}
      <SupervisionObjectives />
    </div>
  );
}
