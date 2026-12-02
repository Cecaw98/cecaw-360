'use client';
import { ClientLoansPanel } from '@/features/clients/client-loans-panel';

import {
  MISSION_STATUS_LABELS,
  type MissionStatus,
  formatDateDouala,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { use } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';

interface ClientDetail {
  id: string;
  sourceSystem: string;
  sourceClientId: string;
  displayName: string;
  clientType: string;
  status: string;
  phone: string | null;
  sourceSnapshotAt: string | null;
  agency: { name: string };
  locations: {
    id: string;
    locationType: string;
    addressText: string | null;
    latitude: number | null;
    longitude: number | null;
    verificationStatus: string;
  }[];
  recentMissions: {
    id: string;
    reference: string;
    title: string;
    status: MissionStatus;
    scheduledStartAt: string | null;
  }[];
}

const LOCATION_TYPES: Record<string, string> = { HOME: 'Domicile', BUSINESS: 'Activité' };
const VERIFICATION: Record<string, string> = {
  DECLARED: 'Déclaré',
  VISITED: 'Visité',
  VERIFIED: 'Vérifié',
  DISPUTED: 'Contesté',
  OBSOLETE: 'Obsolète',
};

export default function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const client = useQuery({
    queryKey: ['client', id],
    queryFn: () => api.request<ClientDetail>(`/clients/${id}`),
  });
  if (client.isPending) return <Loading />;
  if (client.isError) return <ErrorState error={client.error} />;
  const c = client.data;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link href="/clients" className="text-cecaw-blue-700 inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> Retour aux clients
      </Link>
      <div>
        <p className="text-cecaw-gray-700 font-mono text-sm">
          {c.sourceSystem} · {c.sourceClientId}
        </p>
        <h1 className="text-cecaw-blue-900 text-2xl font-bold">{c.displayName}</h1>
        <p className="text-cecaw-gray-700 text-sm">
          {c.clientType} · {c.agency.name} · {c.phone ?? 'téléphone non renseigné'}
          {c.sourceSnapshotAt && ` · données source au ${formatDateDouala(c.sourceSnapshotAt)}`}
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Lieux connus</CardTitle>
          </CardHeader>
          <CardContent>
            {c.locations.length === 0 ? (
              <p className="text-cecaw-gray-700 text-sm">Aucun lieu enregistré.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {c.locations.map((l) => (
                  <li key={l.id}>
                    <div className="flex items-center gap-2 font-medium">
                      {LOCATION_TYPES[l.locationType] ?? l.locationType}
                      <Badge tone={l.verificationStatus === 'VERIFIED' ? 'success' : 'neutral'}>
                        {VERIFICATION[l.verificationStatus]}
                      </Badge>
                    </div>
                    <div className="text-cecaw-gray-700 text-xs">
                      {l.addressText}
                      {l.latitude !== null && l.longitude !== null
                        ? ` — ${l.latitude.toFixed(5)}, ${l.longitude.toFixed(5)}`
                        : ' — sans coordonnées'}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Dernières missions</CardTitle>
          </CardHeader>
          <CardContent>
            {c.recentMissions.length === 0 ? (
              <p className="text-cecaw-gray-700 text-sm">
                Aucune mission visible dans votre périmètre.
              </p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {c.recentMissions.map((m) => (
                  <li key={m.id}>
                    <Link
                      href={`/missions/${m.id}`}
                      className="text-cecaw-blue-700 font-mono text-xs"
                    >
                      {m.reference}
                    </Link>{' '}
                    — {m.scheduledStartAt ? formatDateTimeDouala(m.scheduledStartAt) : '—'} —{' '}
                    {MISSION_STATUS_LABELS[m.status]}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      <ClientLoansPanel clientId={c.id} clientName={c.displayName}/>
    </div>
  );
}
