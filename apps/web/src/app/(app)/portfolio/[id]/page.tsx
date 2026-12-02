'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ClientLoans } from '@cecaw/ui';
import { usePortfolioLoan } from '@/features/portfolio/api';
import { useDeclareGuarantee } from '@/features/guarantees/use-declare-guarantee';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
import { Loading, ErrorState, PageHeader } from '@/components/ui/states';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import type { MapLocation } from '@/features/locations/status';
const LocationsMap = dynamic(() => import('@/features/locations/locations-map'), {
  ssr: false,
  loading: () => <Loading label="Chargement de la carte…" />,
});
export default function PortfolioDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: session } = useSession();
  const read =
    can(session?.user.permissions ?? [], 'client', 'read') &&
    can(session?.user.permissions ?? [], 'loan', 'read');
  const query = usePortfolioLoan(id, read);
  const [showMap, setShowMap] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const qc = useQueryClient();
  const declare = useDeclareGuarantee(() =>
    qc.invalidateQueries({ queryKey: ['portfolio-loan', id] }),
  );
  if (!read) return <Alert tone="danger">Vous n’avez pas accès à ce dossier de crédit.</Alert>;
  if (query.isPending) return <Loading />;
  if (query.isError) return <ErrorState error={query.error} />;
  const loan = query.data;
  const places = [
    ...loan.guarantees.flatMap((g) =>
      g.locations.map((l) => ({ ...l, ownerLabel: `Garantie ${g.reference}` })),
    ),
    ...loan.guarantors.flatMap((g) =>
      g.locations.map((l) => ({ ...l, ownerLabel: `Caution ${g.name}` })),
    ),
  ];
  const points: MapLocation[] = places.filter(
    (p): p is typeof p & { latitude: number; longitude: number } =>
      p.latitude !== null && p.longitude !== null,
  );
  const chosen = points.find((p) => p.id === selected);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Link className="text-sm underline" href="/portfolio">
        ← Suivi du portefeuille
      </Link>
      <PageHeader
        title={`Dossier de crédit ${loan.sourceLoanId}`}
        description={`${loan.client.displayName} · ${loan.client.sourceClientId} · ${loan.client.agency.name}`}
        actions={
          <Link className="rounded-md border px-3 py-2 text-sm" href={`/clients/${loan.client.id}`}>
            Fiche client et localisations
          </Link>
        }
      />
      <Alert>
        Données de référence importées en lecture seule. Les garanties et cautions ci-dessous
        appartiennent à ce dossier de crédit ; celles déclarées sur le terrain sont signalées et ne
        sont pas rapprochées du système bancaire.
      </Alert>
      {declare.status}
      {declare.form}
      <ClientLoans
        loans={[loan]}
        onAddGuarantee={declare.onAddGuarantee}
        onAddGuarantor={declare.onAddGuarantor}
      />
      <Card className="flex flex-col gap-3 p-4">
        <h2 className="font-semibold text-cecaw-blue-900">
          Carte des garanties et cautions du dossier
        </h2>
        <p className="text-sm">
          {points.length} position(s) GPS disponible(s) sur {places.length} lieu(x) renseigné(s).
          Les lieux sans GPS restent consultables dans les fiches ci-dessus.
        </p>
        {!!points.length && (
          <button
            className="min-h-11 self-start rounded-md border px-4 text-sm"
            aria-expanded={showMap}
            onClick={() => setShowMap(!showMap)}
          >
            {showMap ? 'Masquer la carte' : 'Afficher la carte des garanties et cautions'}
          </button>
        )}
        {!points.length && (
          <p className="text-sm text-cecaw-gray-700">
            Aucune position GPS disponible pour les garanties et cautions de ce dossier.
          </p>
        )}
        {showMap && (
          <>
            <p className="text-xs text-cecaw-gray-700">
              Fond OpenStreetMap en ligne. La couleur indique le statut de vérification du lieu,
              sans validation automatique.
            </p>
            {tileError && (
              <Alert tone="warning">
                Le fond de carte est indisponible. Les coordonnées et adresses restent consultables.
              </Alert>
            )}
            <div role="region" aria-label="Carte des garanties et cautions">
              <LocationsMap
                points={points}
                onSelect={setSelected}
                onTilesError={() => setTileError(true)}
              />
            </div>
            {chosen && (
              <p role="status" className="text-sm">
                {chosen.ownerLabel} · {chosen.addressText} · {chosen.latitude.toFixed(5)},{' '}
                {chosen.longitude.toFixed(5)}
              </p>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
