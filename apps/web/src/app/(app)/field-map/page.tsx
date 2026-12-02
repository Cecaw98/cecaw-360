'use client';

import {
  FIELD_POSITION_SOURCE_LABELS,
  type FieldAgentsResponse,
  type ItineraryResponse,
  type LatestPositionsResponse,
  doualaDayKey,
  doualaLocalToIso,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useSession } from '@/features/auth/use-session';
import type { MapMarker } from '@/features/field-positions/field-map';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';
import { can } from '@/lib/permissions';

const FieldMap = dynamic(() => import('@/features/field-positions/field-map'), {
  ssr: false,
  loading: () => <Loading label="Chargement de la carte…" />,
});

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const age = (minutes: number) =>
  minutes < 60
    ? `${minutes} min`
    : minutes < 1440
      ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
      : `${Math.floor(minutes / 1440)} j`;
const km = (m: number) =>
  m < 1000
    ? `${Math.round(m)} m`
    : `${(m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`;

/** Terminaux sur le terrain (D-042) : dernières positions ponctuelles et parcours reconstitué. */
export default function FieldMapPage() {
  const { data: session } = useSession();
  const allowed = can(session?.user.permissions ?? [], 'field_position', 'read');
  const today = doualaDayKey(new Date());
  const [agencyId, setAgencyId] = useState('');
  const [days, setDays] = useState('');
  const [agentId, setAgentId] = useState('');
  const [fromDay, setFromDay] = useState(today);
  const [toDay, setToDay] = useState(today);
  const [tileError, setTileError] = useState(false);

  const latest = useQuery({
    queryKey: ['field-positions', agencyId, days],
    enabled: allowed,
    queryFn: () =>
      api.request<LatestPositionsResponse>(`/field-positions/latest${toQuery({ agencyId, days })}`),
  });
  const agents = useQuery({
    queryKey: ['field-agents', agencyId],
    enabled: allowed,
    queryFn: () =>
      api.request<FieldAgentsResponse>(`/field-positions/agents${toQuery({ agencyId })}`),
  });
  const itinerary = useQuery({
    queryKey: ['field-itinerary', agentId, agencyId, fromDay, toDay],
    enabled: allowed && !!agentId && !!fromDay && !!toDay && fromDay <= toDay,
    queryFn: () =>
      api.request<ItineraryResponse>(
        `/field-positions/itinerary${toQuery({
          agentId,
          agencyId,
          from: doualaLocalToIso(fromDay, '00:00'),
          to: doualaLocalToIso(addDays(toDay, 1), '00:00'),
        })}`,
      ),
  });

  if (!allowed)
    return <Alert tone="danger">Votre profil ne permet pas de consulter les positions.</Alert>;

  const markers: MapMarker[] = agentId
    ? (itinerary.data?.points ?? []).map((p) => ({
        id: `${p.order}`,
        latitude: p.latitude,
        longitude: p.longitude,
        order: p.order,
        title: `${p.order}. ${FIELD_POSITION_SOURCE_LABELS[p.source]} · ${p.missionReference}`,
        detail: formatDateTimeDouala(p.recordedAtDevice),
      }))
    : (latest.data?.items ?? []).map((i) => ({
        id: `${i.agent.id}:${i.position.deviceId ?? 'unknown'}`,
        latitude: i.position.latitude,
        longitude: i.position.longitude,
        stale: i.stale,
        title: `${i.agent.name} (${i.agent.employeeCode})`,
        detail: `${FIELD_POSITION_SOURCE_LABELS[i.position.source]} · ${formatDateTimeDouala(i.position.recordedAtDevice)}${i.position.receivedAtServer ? ` · Reçu : ${formatDateTimeDouala(i.position.receivedAtServer)}` : ''} · il y a ${age(i.ageMinutes)}`,
      }));
  const showPeriod = (from: string, to: string) => {
    setFromDay(from);
    setToDay(to);
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title="Terminaux sur le terrain"
        description="Dernière position connue des agents et parcours reconstitué, à partir des seuls relevés ponctuels de leur activité."
      />
      <Alert>
        Aucun suivi continu : la position n’est relevée qu’au début et à la fin d’une visite et lors
        d’une photo de preuve. Entre deux relevés, la position de l’agent est inconnue. Chaque
        consultation est journalisée.
      </Alert>

      <Card className="grid gap-3 p-4 md:grid-cols-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="fm-agency">Agence</Label>
          <Select
            id="fm-agency"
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
          <Label htmlFor="fm-days">Dernière position recherchée sur</Label>
          <Select id="fm-days" value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="">Période configurée</option>
            <option value="1">24 heures</option>
            <option value="7">7 jours</option>
            <option value="30">30 jours</option>
          </Select>
        </div>
        <div className="flex flex-col gap-1 md:col-span-2">
          <Label htmlFor="fm-agent">Parcours de l’agent</Label>
          <Select id="fm-agent" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            <option value="">— Dernières positions de tous les agents —</option>
            {agents.data?.items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} ({i.employeeCode})
              </option>
            ))}
          </Select>
        </div>
        {agentId && (
          <div className="flex flex-wrap items-end gap-3 md:col-span-4">
            <div className="flex flex-col gap-1">
              <Label htmlFor="fm-from">Du</Label>
              <Input
                id="fm-from"
                type="date"
                value={fromDay}
                onChange={(e) => setFromDay(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="fm-to">Au (inclus)</Label>
              <Input
                id="fm-to"
                type="date"
                value={toDay}
                onChange={(e) => setToDay(e.target.value)}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => showPeriod(today, today)}
            >
              Aujourd’hui
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => showPeriod(addDays(today, -1), addDays(today, -1))}
            >
              Hier
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => showPeriod(addDays(today, -6), today)}
            >
              7 derniers jours
            </Button>
          </div>
        )}
      </Card>

      {agents.isError && <ErrorState error={agents.error} />}
      {agents.data?.truncated && (
        <Alert tone="warning">
          La liste est limitée à 500 agents. Sélectionnez une agence pour affiner.
        </Alert>
      )}
      {agentId && (!fromDay || !toDay || fromDay > toDay) && (
        <Alert tone="danger">Sélectionnez une période valide.</Alert>
      )}
      {tileError && (
        <Alert tone="warning">
          Le fond de carte est indisponible. Les positions restent consultables dans le tableau.
        </Alert>
      )}

      {agentId ? (
        !fromDay || !toDay || fromDay > toDay ? (
          <Alert tone="warning">La fin de période doit suivre son début.</Alert>
        ) : itinerary.isPending ? (
          <Loading label="Reconstitution du parcours…" />
        ) : itinerary.isError ? (
          <ErrorState error={itinerary.error} />
        ) : (
          <>
            <Card role="region" className="flex flex-col gap-2 p-4" aria-label="Résumé du parcours">
              <h2 className="text-cecaw-blue-900 font-semibold">
                Parcours de {itinerary.data.agent.name} ({itinerary.data.agent.employeeCode})
              </h2>
              <p className="text-sm">{itinerary.data.notice}</p>
              <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <dt className="text-cecaw-gray-700 text-xs">Relevés</dt>
                  <dd className="font-semibold">{itinerary.data.summary.points}</dd>
                </div>
                <div>
                  <dt className="text-cecaw-gray-700 text-xs">Visites</dt>
                  <dd className="font-semibold">{itinerary.data.summary.visits}</dd>
                </div>
                <div>
                  <dt className="text-cecaw-gray-700 text-xs">Visites sans position</dt>
                  <dd className="font-semibold">{itinerary.data.summary.visitsWithoutGps}</dd>
                </div>
                <div>
                  <dt className="text-cecaw-gray-700 text-xs">Distance à vol d’oiseau</dt>
                  <dd className="font-semibold">{km(itinerary.data.summary.straightLineMeters)}</dd>
                </div>
                <div>
                  <dt className="text-cecaw-gray-700 text-xs">Premier → dernier relevé</dt>
                  <dd className="font-semibold">
                    {itinerary.data.summary.first
                      ? `${formatDateTimeDouala(itinerary.data.summary.first)} → ${formatDateTimeDouala(itinerary.data.summary.last!)}`
                      : '—'}
                  </dd>
                </div>
              </dl>
              {itinerary.data.summary.truncated && (
                <Alert tone="warning">
                  Période trop chargée : seuls les premiers relevés sont affichés. Réduisez la
                  période.
                </Alert>
              )}
            </Card>
            {itinerary.data.points.length === 0 ? (
              <EmptyState>Aucun relevé de position pour cet agent sur cette période.</EmptyState>
            ) : (
              <>
                <div role="region" aria-label="Carte du parcours">
                  <FieldMap markers={markers} itinerary onTilesError={() => setTileError(true)} />
                </div>
                <Card className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <caption className="text-cecaw-gray-700 px-4 py-2 text-left text-xs">
                      Relevés dans l’ordre de l’heure du terminal ; écart à vol d’oiseau depuis le
                      relevé précédent.
                    </caption>
                    <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-xs">
                      <tr>
                        <th className="px-3 py-2">N°</th>
                        <th className="px-3 py-2">Relevé</th>
                        <th className="px-3 py-2">Mission</th>
                        <th className="px-3 py-2">Heure du terminal</th>
                        <th className="px-3 py-2">Reçu par le serveur</th>
                        <th className="px-3 py-2 text-right">Précision</th>
                        <th className="px-3 py-2 text-right">Écart</th>
                      </tr>
                    </thead>
                    <tbody>
                      {itinerary.data.points.map((p) => (
                        <tr key={p.order} className="border-cecaw-gray-100 border-t">
                          <td className="px-3 py-2">{p.order}</td>
                          <td className="px-3 py-2">{FIELD_POSITION_SOURCE_LABELS[p.source]}</td>
                          <td className="px-3 py-2">{p.missionReference}</td>
                          <td className="px-3 py-2">{formatDateTimeDouala(p.recordedAtDevice)}</td>
                          <td className="px-3 py-2">
                            {p.receivedAtServer ? formatDateTimeDouala(p.receivedAtServer) : '—'}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {p.accuracyMeters !== null ? `${Math.round(p.accuracyMeters)} m` : '—'}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {p.legMeters !== null ? km(p.legMeters) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              </>
            )}
          </>
        )
      ) : latest.isPending ? (
        <Loading />
      ) : latest.isError ? (
        <ErrorState error={latest.error} />
      ) : latest.data.items.length === 0 ? (
        <EmptyState>Aucune position relevée sur cette période.</EmptyState>
      ) : (
        <>
          <p className="text-sm">
            Bleu : position récente ; gris : position de plus de{' '}
            {age(latest.data.staleAfterMinutes)}
            {latest.data.staleProvisional
              ? ' (seuil provisoire, réglable dans Configurations)'
              : ''}
            .
          </p>
          <div role="region" aria-label="Carte des dernières positions">
            <FieldMap markers={markers} onTilesError={() => setTileError(true)} />
          </div>
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Dernière position connue par agent</caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-xs">
                <tr>
                  <th className="px-3 py-2">Agent</th>
                  <th className="px-3 py-2">Terminal</th>
                  <th className="px-3 py-2">Dernier relevé</th>
                  <th className="px-3 py-2">Heure du terminal</th>
                  <th className="px-3 py-2">Ancienneté</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {latest.data.items.map((i) => (
                  <tr
                    key={`${i.agent.id}:${i.position.deviceId ?? 'unknown'}`}
                    className="border-cecaw-gray-100 border-t"
                  >
                    <td className="px-3 py-2">
                      {i.agent.name}
                      <span className="text-cecaw-gray-700 block text-xs">
                        {i.agent.employeeCode}
                        {i.agent.agencyName ? ` · ${i.agent.agencyName}` : ''}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {i.device ? (
                        <>
                          {i.device.deviceName ?? i.device.deviceId}
                          {i.device.lastSeenAt && (
                            <span className="text-cecaw-gray-700 block">
                              Dernier contact : {formatDateTimeDouala(i.device.lastSeenAt)}
                            </span>
                          )}
                        </>
                      ) : i.position.deviceId ? (
                        `Identifiant relevé : ${i.position.deviceId}`
                      ) : (
                        'Terminal non identifié'
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {FIELD_POSITION_SOURCE_LABELS[i.position.source]}
                      <span className="text-cecaw-gray-700 block text-xs">
                        {i.position.missionReference}
                      </span>
                      <span className="block text-xs text-cecaw-gray-700">
                        GPS : {i.position.latitude.toFixed(5)}, {i.position.longitude.toFixed(5)} ·
                        Précision{' '}
                        {i.position.accuracyMeters !== null
                          ? `${Math.round(i.position.accuracyMeters)} m`
                          : 'non fournie'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {formatDateTimeDouala(i.position.recordedAtDevice)}
                      <span className="block text-xs text-cecaw-gray-700">
                        Reçu :{' '}
                        {i.position.receivedAtServer
                          ? formatDateTimeDouala(i.position.receivedAtServer)
                          : 'non conservé'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <span className={i.stale ? 'text-cecaw-gray-700' : 'font-semibold'}>
                        {age(i.ageMinutes)}
                        {i.stale ? ' · ancienne' : ''}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const day = doualaDayKey(i.position.recordedAtDevice);
                          showPeriod(day, day);
                          setAgentId(i.agent.id);
                        }}
                      >
                        Voir le parcours du jour
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}
