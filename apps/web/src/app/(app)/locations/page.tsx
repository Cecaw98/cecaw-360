'use client';

import { type Paginated, formatDateTimeDouala } from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { toQuery } from '@/features/missions/api';
import { type MapLocation, STATUS_COLORS } from '@/features/locations/status';
import { api } from '@/lib/api';

const LocationsMap = dynamic(() => import('@/features/locations/locations-map'), {
  ssr: false,
  loading: () => <Loading label="Chargement de la carte…" />,
});

const STATUS: Record<string, [string, BadgeTone]> = {
  DECLARED: ['Déclaré', 'neutral'],
  VISITED: ['Visité', 'info'],
  VERIFIED: ['Vérifié', 'success'],
  DISPUTED: ['Contesté', 'danger'],
  OBSOLETE: ['Obsolète', 'neutral'],
};

interface LocationRow extends MapLocation {
  ownerType: string;
  locationType: string;
  neighborhood: string | null;
  city: string | null;
  accuracyMeters: number | null;
  updatedAt: string;
}

interface HistoryRow {
  id: string;
  previousStatus: string | null;
  newStatus: string | null;
  newLatitude: number | null;
  newLongitude: number | null;
  reason: string;
  changedBy: string;
  changedAt: string;
}

export default function LocationsPage() {
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const locations = useQuery({
    queryKey: ['locations', status],
    queryFn: () =>
      api.request<Paginated<LocationRow>>(
        `/locations${toQuery({ verificationStatus: status, withCoordinates: 'true', pageSize: 500 })}`,
      ),
  });
  const history = useQuery({
    queryKey: ['location-history', selected],
    enabled: !!selected,
    queryFn: () => api.request<{ items: HistoryRow[] }>(`/locations/${selected}/history`),
  });
  const current = locations.data?.items.find((l) => l.id === selected);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title="Lieux"
        description="Domiciles et lieux d’activité géolocalisés. Le lieu de référence et la position d’un téléphone restent deux informations distinctes."
        actions={
          <Select
            aria-label="Statut de vérification"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-56"
          >
            <option value="">Tous les statuts</option>
            {Object.entries(STATUS).map(([k, [label]]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        }
      />
      {locations.isPending ? (
        <Loading />
      ) : locations.isError ? (
        <ErrorState error={locations.error} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="flex flex-col gap-2 lg:col-span-2">
            {tilesFailed && (
              <Alert tone="warning">
                Fonds de carte indisponibles (pas d’accès à Internet) : utilisez la liste des lieux
                ci-dessous.
              </Alert>
            )}
            <LocationsMap
              points={locations.data.items}
              onSelect={setSelected}
              onTilesError={() => setTilesFailed(true)}
            />
            <div className="flex flex-wrap gap-3 text-xs">
              {Object.entries(STATUS).map(([k, [label]]) => (
                <span key={k} className="inline-flex items-center gap-1">
                  <span
                    className="inline-block size-3 rounded-full"
                    style={{ background: STATUS_COLORS[k] }}
                  />{' '}
                  {label}
                </span>
              ))}
              <span className="text-cecaw-gray-500">
                {locations.data.items.length} lieu(x) géolocalisé(s) sur {locations.data.total}.
              </span>
            </div>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{current ? current.ownerLabel : 'Historique d’un lieu'}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              {!current ? (
                <p className="text-cecaw-gray-700">
                  Sélectionnez un lieu sur la carte ou dans la liste.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  <p>{current.addressText}</p>
                  <Badge tone={STATUS[current.verificationStatus]?.[1] ?? 'neutral'}>
                    {STATUS[current.verificationStatus]?.[0]}
                  </Badge>
                  <ol className="border-cecaw-gray-300 flex flex-col gap-2 border-l pl-3">
                    {(history.data?.items ?? []).map((h) => (
                      <li key={h.id}>
                        <div className="font-medium">
                          {h.previousStatus ? `${STATUS[h.previousStatus]?.[0]} → ` : ''}
                          {h.newStatus ? STATUS[h.newStatus]?.[0] : ''}
                        </div>
                        <div className="text-cecaw-gray-700 text-xs">
                          {formatDateTimeDouala(h.changedAt)} — {h.changedBy}
                        </div>
                        <div className="text-xs italic">{h.reason}</div>
                      </li>
                    ))}
                    {history.data?.items.length === 0 && (
                      <li className="text-cecaw-gray-500 text-xs">
                        Aucun historique (lieu importé).
                      </li>
                    )}
                  </ol>
                </div>
              )}
            </CardContent>
          </Card>
          <Card className="overflow-x-auto lg:col-span-3">
            <table className="w-full text-sm">
              <caption className="sr-only">Liste des lieux</caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Propriétaire</th>
                  <th className="px-3 py-2">Adresse</th>
                  <th className="px-3 py-2">Coordonnées</th>
                  <th className="px-3 py-2">Statut</th>
                </tr>
              </thead>
              <tbody>
                {locations.data.items.slice(0, 100).map((l) => (
                  <tr
                    key={l.id}
                    className={`border-cecaw-gray-100 cursor-pointer border-t ${l.id === selected ? 'bg-cecaw-blue-50' : ''}`}
                    onClick={() => setSelected(l.id)}
                  >
                    <td className="px-3 py-2">
                      {l.ownerLabel}
                      <span className="text-cecaw-gray-500 ml-1 text-xs">
                        {l.ownerType === 'CLIENT' ? 'client' : 'prospect'}
                      </span>
                    </td>
                    <td className="px-3 py-2">{l.addressText}</td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {l.latitude.toFixed(5)}, {l.longitude.toFixed(5)}
                      {l.accuracyMeters !== null && ` (± ${Math.round(l.accuracyMeters)} m)`}
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={STATUS[l.verificationStatus]?.[1] ?? 'neutral'}>
                        {STATUS[l.verificationStatus]?.[0]}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}
