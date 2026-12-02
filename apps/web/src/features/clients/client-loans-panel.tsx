'use client';
import {
  grantedScope,
  type ClientPlaceInput,
  type ClientPlacesCreate,
  type LoanRecord,
  type Paginated,
} from '@cecaw/shared';
import { ClientLoans, LocationCaptureForm, type LocationTarget } from '@cecaw/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/features/auth/use-session';
import { Pagination } from '@/components/ui/pagination';
import { useDeclareGuarantee } from '@/features/guarantees/use-declare-guarantee';
import { ErrorState, Loading } from '@/components/ui/states';
export function ClientLoansPanel({
  clientId,
  clientName,
}: {
  clientId: string;
  clientName: string;
}) {
  const { data: session } = useSession();
  const permissions = session?.user.permissions ?? [];
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<LocationTarget | null>(null);
  const pending = useRef<{ key: string; body: ClientPlacesCreate } | null>(null);
  const qc = useQueryClient();
  const canRead = !!grantedScope(permissions, 'loan', 'read');
  const canCreate = !!grantedScope(permissions, 'location', 'create');
  const loans = useQuery({
    queryKey: ['client-loans', clientId, page],
    enabled: canRead,
    queryFn: () =>
      api.request<Paginated<LoanRecord>>(`/clients/${clientId}/loans?page=${page}&pageSize=20`),
  });
  const declare = useDeclareGuarantee(() =>
    qc.invalidateQueries({ queryKey: ['client-loans', clientId] }),
  );
  const client: LocationTarget = {
    ownerType: 'CLIENT',
    ownerId: clientId,
    label: `Client ${clientName}`,
  };
  const targets: LocationTarget[] = [
    client,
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
  const open = (target: LocationTarget) => {
    pending.current = null;
    setSelected(target);
  };
  const save = async (locations: ClientPlaceInput[]) => {
    pending.current ??= {
      key: crypto.randomUUID(),
      body: { locations, recordedAtDevice: new Date().toISOString() },
    };
    await api.request(`/clients/${clientId}/locations`, {
      method: 'POST',
      idempotencyKey: pending.current.key,
      body: pending.current.body,
    });
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['client', clientId] }),
      qc.invalidateQueries({ queryKey: ['client-loans', clientId] }),
    ]);
    setSelected(null);
    pending.current = null;
  };
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-cecaw-blue-900">
          Dossiers de prêts et localisations
        </h2>
        {canCreate && (
          <button
            onClick={() => open(client)}
            className="min-h-11 rounded-lg bg-cecaw-blue-900 px-4 text-sm font-semibold text-white"
          >
            Ajouter des localisations
          </button>
        )}
      </div>
      <p className="text-xs text-cecaw-gray-700">
        Données importées en lecture seule ; les encours ne sont pas des soldes en temps réel.
      </p>
      {declare.status}
      {declare.form}
      {selected && (
        <LocationCaptureForm
          key={`${selected.ownerType}:${selected.ownerId}`}
          initial={selected}
          targets={targets}
          onSave={save}
          onCancel={() => setSelected(null)}
        />
      )}
      {!canRead ? (
        <p className="text-sm">Votre profil n’autorise pas la consultation des prêts.</p>
      ) : loans.isPending ? (
        <Loading />
      ) : loans.isError ? (
        <ErrorState error={loans.error} />
      ) : (
        <>
          <ClientLoans
            loanHref={(id) => `/portfolio/${id}`}
            loans={loans.data.items}
            onLocate={canCreate ? open : undefined}
            onAddGuarantee={declare.onAddGuarantee}
            onAddGuarantor={declare.onAddGuarantor}
          />
          <Pagination page={page} pageSize={20} total={loans.data.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}
