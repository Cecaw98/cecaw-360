'use client';
import { use } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { formatDateTimeDouala, type ProspectStatus, type ClientRecord } from '@cecaw/shared';
import { api } from '@/lib/api';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
import { Alert } from '@/components/ui/alert';
import { Loading, ErrorState, PageHeader } from '@/components/ui/states';
import { Card } from '@/components/ui/card';
interface Prospect {
  id: string;
  reference: string;
  firstName: string;
  lastName: string;
  businessName: string | null;
  phone: string | null;
  activity: string | null;
  interest: string | null;
  qualification: string | null;
  status: ProspectStatus;
  createdAt: string;
  agency: { name: string };
  locations: ClientRecord['locations'];
  recentMissions: { id: string; reference: string; title: string }[];
}
const PLACE_STATUS: Record<string, string> = {
  VERIFIED: 'Lieu vérifié',
  VISITED: 'Lieu visité, non vérifié',
  DECLARED: 'Lieu déclaré, non vérifié',
  DISPUTED: 'Localisation contestée',
  OBSOLETE: 'Localisation obsolète',
};
const STATUS: Record<string, string> = {
  NEW: 'Nouveau',
  CONTACTED: 'Contacté',
  HOT: 'Chaud',
  WARM: 'Tiède',
  COLD: 'Froid',
  CONVERTED: 'Converti',
  CLOSED: 'Clos',
};
export default function ProspectDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data } = useSession();
  const allowed = can(data?.user.permissions ?? [], 'prospect', 'read');
  const q = useQuery({
    queryKey: ['prospect', id],
    enabled: allowed,
    queryFn: () => api.request<Prospect>(`/prospects/${id}`),
  });
  if (!allowed) return <Alert tone="danger">Vous n’avez pas accès aux prospects.</Alert>;
  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} />;
  const p = q.data;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link className="text-sm underline" href="/prospects">
        ← Prospects
      </Link>
      <PageHeader
        title={`${p.lastName} ${p.firstName}`}
        description={`${p.reference} · ${p.agency.name}`}
      />
      <Card className="grid gap-3 p-4 sm:grid-cols-2">
        <div>
          <p className="text-xs text-cecaw-gray-700">Nom commercial</p>
          <p>{p.businessName ?? 'Non renseigné'}</p>
        </div>
        <div>
          <p className="text-xs text-cecaw-gray-700">Téléphone</p>
          <p>{p.phone ?? 'Non renseigné'}</p>
        </div>
        <div>
          <p className="text-xs text-cecaw-gray-700">Activité</p>
          <p>{p.activity ?? 'Non renseignée'}</p>
        </div>
        <div>
          <p className="text-xs text-cecaw-gray-700">Besoin exprimé</p>
          <p>{p.interest ?? 'Non renseigné'}</p>
        </div>
        <div>
          <p className="text-xs text-cecaw-gray-700">Statut</p>
          <p>{STATUS[p.status] ?? p.status}</p>
        </div>
        <div>
          <p className="text-xs text-cecaw-gray-700">Créé le</p>
          <p>{formatDateTimeDouala(p.createdAt)}</p>
        </div>
        {p.qualification && <p className="sm:col-span-2">Qualification : {p.qualification}</p>}
      </Card>
      <h2 className="font-semibold text-cecaw-blue-900">Localisations du prospect</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {p.locations.map((l) => (
          <Card className="flex flex-col gap-2 p-4" key={l.id}>
            <h3 className="font-semibold">
              {l.locationType === 'BUSINESS'
                ? 'Lieu d’activité'
                : l.locationType === 'HOME'
                  ? 'Domicile'
                  : 'Autre lieu'}
            </h3>
            <p>{l.addressText ?? 'Adresse non renseignée'}</p>
            <p className="text-sm">{[l.neighborhood, l.city].filter(Boolean).join(' · ')}</p>
            {l.latitude !== null && l.longitude !== null ? (
              <>
                <p className="text-sm">
                  {l.latitude.toFixed(5)}, {l.longitude.toFixed(5)}
                  {l.accuracyMeters !== null
                    ? ` · Précision ${Math.round(l.accuracyMeters)} m`
                    : ''}
                </p>
                <a
                  className="min-h-11 py-2 text-sm underline"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={`https://www.openstreetmap.org/?mlat=${l.latitude}&mlon=${l.longitude}#map=17/${l.latitude}/${l.longitude}`}
                >
                  Voir ce lieu sur la carte
                </a>
              </>
            ) : (
              <p className="text-sm text-cecaw-gray-700">Position GPS non relevée.</p>
            )}
            <p className="text-xs text-cecaw-gray-700">
              {PLACE_STATUS[l.verificationStatus] ?? l.verificationStatus}
            </p>
          </Card>
        ))}
      </div>
      {!p.locations.length && (
        <p className="text-sm">
          Aucun lieu renseigné ou aucune localisation accessible pour votre compte.
        </p>
      )}
      {!!p.recentMissions.length && (
        <Card className="flex flex-col gap-2 p-4">
          <h2 className="font-semibold">Missions liées</h2>
          {p.recentMissions.map((m) => (
            <Link className="text-sm underline" key={m.id} href={`/missions/${m.id}`}>
              {m.reference} — {m.title}
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
