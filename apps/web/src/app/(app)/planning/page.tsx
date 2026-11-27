'use client';

import {
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_LABELS,
  DOMAIN_LABELS,
  MISSION_DOMAINS,
  type CalendarCategory,
  doualaDayKey,
  doualaLocalToIso,
  doualaTime,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { cn } from '@cecaw/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useSession } from '@/features/auth/use-session';
import { type CalendarResponse, useCalendar, useMissions } from '@/features/missions/api';
import { MissionStatusBadge } from '@/features/missions/mission-status';

const CATEGORY_STYLE: Record<CalendarCategory, string> = {
  done: 'bg-green-50 text-status-success border-status-success/30',
  planned: 'bg-cecaw-blue-50 text-cecaw-blue-900 border-cecaw-blue-700/30',
  late: 'bg-red-50 text-status-danger border-status-danger/30',
  postponed: 'bg-cecaw-yellow-50 text-status-warning border-status-warning/40',
  cancelled: 'bg-cecaw-gray-100 text-cecaw-gray-700 border-cecaw-gray-300',
};
const WEEKDAYS = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'];

/** Jours calendaires manipulés comme des dates UTC « nues » (AAAA-MM-JJ). */
const day = (key: string) => new Date(`${key}T00:00:00Z`);
const keyOf = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (key: string, n: number) => keyOf(new Date(day(key).getTime() + n * 86_400_000));
const mondayOf = (key: string) => addDays(key, -((day(key).getUTCDay() + 6) % 7));

export default function PlanningPage() {
  const { data: session } = useSession();
  const today = doualaDayKey(new Date());
  const [view, setView] = useState<'month' | 'week'>('month');
  const [anchor, setAnchor] = useState(today);
  const [agencyId, setAgencyId] = useState('');
  const [domain, setDomain] = useState('');

  const range = useMemo(() => {
    if (view === 'week') {
      const start = mondayOf(anchor);
      return { start, end: addDays(start, 7) };
    }
    const first = `${anchor.slice(0, 7)}-01`;
    const next = keyOf(
      new Date(Date.UTC(day(first).getUTCFullYear(), day(first).getUTCMonth() + 1, 1)),
    );
    return { start: first, end: next };
  }, [view, anchor]);

  const from = doualaLocalToIso(range.start, '00:00');
  const to = doualaLocalToIso(range.end, '00:00');
  const calendar = useCalendar({
    from,
    to,
    agencyId: agencyId || undefined,
    domain: domain || undefined,
  });

  const move = (dir: -1 | 1) => {
    if (view === 'week') setAnchor(addDays(anchor, 7 * dir));
    else {
      const d = day(anchor);
      setAnchor(keyOf(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dir, 1))));
    }
  };

  const title =
    view === 'month'
      ? new Intl.DateTimeFormat('fr-FR', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(day(range.start))
      : `Semaine du ${new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(day(range.start))}`;

  const scope = session?.user.agencyScope ?? [];

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title="Planning"
        description="Missions prévues, réalisées, reportées, annulées et en retard (heures de Douala)."
      />

      <Card className="flex flex-wrap items-center gap-3 p-3">
        <div className="flex items-center gap-1">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => move(-1)}
            aria-label="Période précédente"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setAnchor(today)}>
            Aujourd’hui
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => move(1)}
            aria-label="Période suivante"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <h2 className="text-cecaw-blue-900 min-w-48 text-lg font-semibold capitalize">{title}</h2>
        <div className="ml-auto flex flex-wrap gap-2">
          <Select
            aria-label="Vue"
            value={view}
            onChange={(e) => setView(e.target.value as 'month' | 'week')}
            className="w-32"
          >
            <option value="month">Mois</option>
            <option value="week">Semaine</option>
          </Select>
          {scope.length > 1 && (
            <Select
              aria-label="Agence"
              value={agencyId}
              onChange={(e) => setAgencyId(e.target.value)}
              className="w-56"
            >
              <option value="">Toutes mes agences</option>
              {scope.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
          <Select
            aria-label="Domaine"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            className="w-44"
          >
            <option value="">Tous les domaines</option>
            {MISSION_DOMAINS.map((d) => (
              <option key={d} value={d}>
                {DOMAIN_LABELS[d]}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {calendar.isError ? (
        <ErrorState error={calendar.error} />
      ) : !calendar.data ? (
        <Loading />
      ) : (
        <>
          <Totals data={calendar.data} from={from} to={to} agencyId={agencyId} domain={domain} />
          {view === 'month' ? (
            <MonthGrid data={calendar.data} start={range.start} end={range.end} today={today} />
          ) : (
            <WeekView
              data={calendar.data}
              start={range.start}
              today={today}
              agencyId={agencyId}
              domain={domain}
            />
          )}
          <p className="text-cecaw-gray-500 text-xs">
            Compteurs calculés depuis la base le {formatDateTimeDouala(calendar.data.refreshedAt)}.
            « En retard » : fin prévue dépassée sans rapport soumis.
          </p>
        </>
      )}
    </div>
  );
}

function missionsLink(fromIso: string, toIso: string, extra: Record<string, string> = {}) {
  const q = new URLSearchParams({
    from: fromIso,
    to: toIso,
    ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)),
  });
  return `/missions?${q.toString()}`;
}

function Totals({
  data,
  from,
  to,
  agencyId,
  domain,
}: {
  data: CalendarResponse;
  from: string;
  to: string;
  agencyId: string;
  domain: string;
}) {
  const extra = { agencyId, domain };
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
      <Link
        href={missionsLink(from, to, extra)}
        className="border-cecaw-gray-300 rounded-lg border bg-white p-3"
      >
        <div className="text-cecaw-gray-700 text-xs">Total</div>
        <div className="text-cecaw-blue-900 text-2xl font-bold">{data.totals.total}</div>
      </Link>
      {CALENDAR_CATEGORIES.map((c) => (
        <Link
          key={c}
          href={missionsLink(from, to, {
            ...extra,
            ...(c === 'late' ? { late: 'true' } : {}),
            ...(c === 'postponed' ? { status: 'POSTPONED' } : {}),
            ...(c === 'cancelled' ? { status: 'CANCELLED' } : {}),
          })}
          className={cn('rounded-lg border p-3', CATEGORY_STYLE[c])}
        >
          <div className="text-xs">{CALENDAR_CATEGORY_LABELS[c]}</div>
          <div className="text-2xl font-bold">{data.totals[c]}</div>
        </Link>
      ))}
    </div>
  );
}

function DayCounters({ counts }: { counts?: Record<CalendarCategory, number> }) {
  if (!counts) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {CALENDAR_CATEGORIES.filter((c) => counts[c] > 0).map((c) => (
        <span
          key={c}
          className={cn('rounded border px-1 text-[11px] font-semibold', CATEGORY_STYLE[c])}
          title={CALENDAR_CATEGORY_LABELS[c]}
        >
          {counts[c]} {CALENDAR_CATEGORY_LABELS[c].toLowerCase()}
        </span>
      ))}
    </div>
  );
}

function MonthGrid({
  data,
  start,
  end,
  today,
}: {
  data: CalendarResponse;
  start: string;
  end: string;
  today: string;
}) {
  const byDay = new Map(data.days.map((d) => [d.date, d]));
  const gridStart = mondayOf(start);
  const cells: string[] = [];
  for (let k = gridStart; k < end || cells.length % 7 !== 0; k = addDays(k, 1)) cells.push(k);
  return (
    <Card className="overflow-x-auto">
      <div className="grid min-w-[720px] grid-cols-7">
        {WEEKDAYS.map((w) => (
          <div
            key={w}
            className="bg-cecaw-gray-100 text-cecaw-gray-700 px-2 py-1 text-xs font-semibold"
          >
            {w}
          </div>
        ))}
        {cells.map((k) => {
          const inMonth = k >= start && k < end;
          const d = byDay.get(k);
          return (
            <Link
              key={k}
              href={missionsLink(
                doualaLocalToIso(k, '00:00'),
                doualaLocalToIso(addDays(k, 1), '00:00'),
              )}
              className={cn(
                'border-cecaw-gray-100 hover:bg-cecaw-blue-50/60 flex min-h-24 flex-col gap-1 border-t border-l p-1.5',
                !inMonth && 'bg-cecaw-gray-100/50 text-cecaw-gray-500',
                k === today && 'ring-cecaw-yellow ring-2 ring-inset',
              )}
              aria-label={`${k} : ${d?.total ?? 0} mission(s)`}
            >
              <span className="text-xs font-semibold">{Number(k.slice(8))}</span>
              {inMonth && <DayCounters counts={d} />}
            </Link>
          );
        })}
      </div>
    </Card>
  );
}

function WeekView({
  data,
  start,
  today,
  agencyId,
  domain,
}: {
  data: CalendarResponse;
  start: string;
  today: string;
  agencyId: string;
  domain: string;
}) {
  const byDay = new Map(data.days.map((d) => [d.date, d]));
  const missions = useMissions({
    from: doualaLocalToIso(start, '00:00'),
    to: doualaLocalToIso(addDays(start, 7), '00:00'),
    agencyId: agencyId || undefined,
    domain: domain || undefined,
    pageSize: 100,
    sort: 'scheduledStartAt:asc',
  });
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="grid gap-3 lg:grid-cols-7">
      {days.map((k, i) => (
        <Card
          key={k}
          className={cn('flex flex-col gap-2 p-2', k === today && 'ring-cecaw-yellow ring-2')}
        >
          <div className="text-sm font-semibold">
            {WEEKDAYS[i]} {Number(k.slice(8))}
          </div>
          <DayCounters counts={byDay.get(k)} />
          <ul className="flex flex-col gap-1">
            {(missions.data?.items ?? [])
              .filter((m) => m.scheduledStartAt && doualaDayKey(m.scheduledStartAt) === k)
              .map((m) => (
                <li key={m.id}>
                  <Link
                    href={`/missions/${m.id}`}
                    className="hover:bg-cecaw-blue-50 block rounded border border-transparent p-1 text-xs"
                  >
                    <span className="font-mono">{doualaTime(m.scheduledStartAt!)}</span>{' '}
                    {m.target.label}
                    <div className="mt-0.5">
                      <MissionStatusBadge status={m.status} late={m.late} />
                    </div>
                  </Link>
                </li>
              ))}
          </ul>
        </Card>
      ))}
      {(missions.data?.total ?? 0) > 100 && (
        <p className="text-cecaw-gray-700 text-xs lg:col-span-7">
          Seules les 100 premières missions de la semaine sont listées ; filtrez par agence ou
          domaine.
        </p>
      )}
    </div>
  );
}
