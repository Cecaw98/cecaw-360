import {
  grantedScope,
  type ClientRecord,
  type ClientSummary,
  type LoanRecord,
  type Paginated,
} from '@cecaw/shared';
import { ClientLoans, LocationCaptureForm, type LocationTarget } from '@cecaw/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSession } from '@/features/auth/use-session';
import { api } from '@/services/api';
import { browserDevice } from '@/services/device';
import { cachedRequest } from '@/offline/runtime';
import { createClientLocationsOffline } from '@/offline/execution';
import { useDeclareGuarantee } from '@/features/guarantees/use-declare-guarantee';
export function ClientsPage() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data: session } = useSession();
  const read = !!grantedScope(session?.user.permissions ?? [], 'client', 'read');
  const clients = useQuery({
    queryKey: ['field-clients', q, page],
    enabled: read,
    queryFn: () =>
      api.request<Paginated<ClientSummary>>(
        `/clients?q=${encodeURIComponent(q)}&page=${page}&pageSize=20`,
      ),
  });
  if (!read) return <p role="alert">Vous n’avez pas accès aux clients.</p>;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-cecaw-blue-900">Clients et prêts</h1>
      <p className="text-sm">Rechercher un client dans vos agences autorisées.</p>
      <label className="text-sm">
        Nom, numéro client ou téléphone
        <input
          className="mt-1 h-12 w-full rounded-lg border px-3"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Rechercher un client"
        />
      </label>
      {clients.isPending ? (
        <p role="status">Recherche…</p>
      ) : clients.isError ? (
        <p role="alert">Recherche indisponible. Une connexion est nécessaire.</p>
      ) : (
        <>
          <p className="text-xs">{clients.data.total} client(s)</p>
          <ul className="flex flex-col gap-3">
            {clients.data.items.map((c) => (
              <li key={c.id}>
                <Link to={`/clients/${c.id}`} className="block rounded-xl border bg-white p-4">
                  <strong className="text-cecaw-blue-900">{c.displayName}</strong>
                  <p className="mt-1 text-xs">
                    {c.sourceClientId} · {c.agency.name}
                  </p>
                  <span className="mt-2 block text-sm underline">Consulter le dossier</span>
                </Link>
              </li>
            ))}
          </ul>
          {!clients.data.total && <p>Aucun client ne correspond.</p>}
          <div className="flex justify-between">
            <button
              className="min-h-11 underline"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Précédent
            </button>
            <span className="self-center text-sm">Page {page}</span>
            <button
              className="min-h-11 underline"
              disabled={page * 20 >= clients.data.total}
              onClick={() => setPage(page + 1)}
            >
              Suivant
            </button>
          </div>
        </>
      )}
    </section>
  );
}
export function ClientPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: session } = useSession();
  const p = session?.user.permissions ?? [];
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<LocationTarget | null>(null);
  const client = useQuery({
    queryKey: ['field-client', id],
    queryFn: () => cachedRequest<ClientRecord>(`client:${id}`, `/clients/${id}`),
  });
  const loans = useQuery({
    queryKey: ['field-client-loans', id, page],
    enabled: !!grantedScope(p, 'loan', 'read'),
    queryFn: () =>
      api.request<Paginated<LoanRecord>>(`/clients/${id}/loans?page=${page}&pageSize=20`),
  });
  const declare = useDeclareGuarantee();
  if (client.isPending) return <p role="status">Chargement du client…</p>;
  if (client.isError) return <p role="alert">Client introuvable ou hors de votre périmètre.</p>;
  const c = client.data;
  const base: LocationTarget = {
    ownerType: 'CLIENT',
    ownerId: c.id,
    label: `Client ${c.displayName}`,
  };
  const targets: LocationTarget[] = [
    base,
    ...(loans.data?.items ?? []).flatMap((l) => [
      ...l.guarantees.map((g) => ({
        ownerType: 'GUARANTEE' as const,
        ownerId: g.id,
        label: `Garantie ${g.reference}`,
      })),
      ...l.guarantors.map((g) => ({
        ownerType: 'GUARANTOR' as const,
        ownerId: g.id,
        label: `Caution ${g.name}`,
      })),
    ]),
  ];
  const canLocate = !!grantedScope(p, 'location', 'create');
  return (
    <section className="flex flex-col gap-4">
      <Link to="/clients" className="text-sm underline">
        ← Rechercher un client
      </Link>
      <header>
        <p className="text-xs">
          {c.sourceSystem} · {c.sourceClientId}
        </p>
        <h1 className="text-xl font-bold text-cecaw-blue-900">{c.displayName}</h1>
        <p className="text-sm">
          {c.agency.name} · {c.phone ?? 'Téléphone non renseigné'}
        </p>
      </header>
      {canLocate && (
        <button
          className="min-h-12 rounded-lg bg-cecaw-blue-900 p-3 font-semibold text-white"
          onClick={() => setSelected(base)}
        >
          Ajouter des localisations
        </button>
      )}
      {selected && (
        <LocationCaptureForm
          key={`${selected.ownerType}:${selected.ownerId}`}
          initial={selected}
          targets={targets}
          onCapture={async () => {
            const r = await browserDevice.capturePositionOnce();
            return 'gps' in r ? r.gps : undefined;
          }}
          onCancel={() => setSelected(null)}
          onSave={async (rows) => {
            await createClientLocationsOffline(c.id, rows);
            navigate('/sync');
          }}
        />
      )}
      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-2 font-semibold">Localisations du client</h2>
        {c.locations.map((l) => (
          <p key={l.id} className="mb-2 text-sm">
            {l.locationType === 'HOME'
              ? 'Domicile'
              : l.locationType === 'BUSINESS'
                ? 'Activité'
                : l.locationType}{' '}
            : {l.addressText}
            {l.latitude !== null && l.longitude !== null
              ? ` · ${l.latitude.toFixed(5)}, ${l.longitude.toFixed(5)}`
              : ' · Sans GPS'}
          </p>
        ))}
        {!c.locations.length && <p className="text-sm">Aucun lieu renseigné.</p>}
      </section>
      <h2 className="font-semibold text-cecaw-blue-900">Dossiers de prêts</h2>
      {declare.form}
      {!grantedScope(p, 'loan', 'read') ? (
        <p>Consultation des prêts non autorisée.</p>
      ) : loans.isPending ? (
        <p role="status">Chargement des prêts…</p>
      ) : loans.isError ? (
        <p role="alert">Dossiers de prêts indisponibles ; une connexion est nécessaire.</p>
      ) : (
        <>
          <ClientLoans
            loanHref={(id) => `/portfolio/${id}`}
            loans={loans.data.items}
            onLocate={canLocate ? setSelected : undefined}
            onAddGuarantee={declare.onAddGuarantee}
            onAddGuarantor={declare.onAddGuarantor}
          />
          <div className="flex justify-between text-sm">
            <button
              className="min-h-11 underline"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Précédent
            </button>
            <p className="self-center">{loans.data.total} dossier(s)</p>
            <button
              className="min-h-11 underline"
              disabled={page * 20 >= loans.data.total}
              onClick={() => setPage(page + 1)}
            >
              Suivant
            </button>
          </div>
        </>
      )}
    </section>
  );
}
