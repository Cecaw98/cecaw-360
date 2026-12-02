'use client';

import { PROSPECT_STATUSES, type Paginated, type ProspectStatus } from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';

const STATUS: Record<ProspectStatus, [string, BadgeTone]> = {
  NEW: ['Nouveau', 'info'],
  CONTACTED: ['Contacté', 'info'],
  HOT: ['Chaud', 'success'],
  WARM: ['Tiède', 'warning'],
  COLD: ['Froid', 'neutral'],
  CONVERTED: ['Converti', 'success'],
  CLOSED: ['Clos', 'neutral'],
};

interface ProspectRow {
  id: string;
  reference: string;
  firstName: string;
  lastName: string;
  businessName: string | null;
  activity: string | null;
  interest: string | null;
  status: ProspectStatus;
  agency: { name: string };
}

function ProspectsList() {
  const { data: session } = useSession();
  // ?q= : lien depuis la recherche transversale.
  const [q, setQ] = useState(useSearchParams().get('q') ?? '');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const prospects = useQuery({
    queryKey: ['prospects', q, status, page],
    queryFn: () =>
      api.request<Paginated<ProspectRow>>(
        `/prospects${toQuery({ q, status, page, pageSize: 25 })}`,
      ),
    placeholderData: (p) => p,
  });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader
        title="Prospects"
        actions={
          can(session?.user.permissions ?? [], 'prospect', 'create') && (
            <Link
              className="rounded-md border px-3 py-2 text-sm text-cecaw-blue-900"
              href="/prospects/new"
            >
              Nouveau prospect
            </Link>
          )
        }
        description="Prospects de votre périmètre."
      />
      <div className="grid gap-3 md:grid-cols-3">
        <Input
          className="md:col-span-2"
          placeholder="Rechercher par nom, entreprise ou référence…"
          aria-label="Rechercher un prospect"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              setQ(e.currentTarget.value.trim());
              setPage(1);
            }
          }}
        />
        <Select
          aria-label="Statut"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tous les statuts</option>
          {PROSPECT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS[s][0]}
            </option>
          ))}
        </Select>
      </div>
      {prospects.isPending ? (
        <Loading />
      ) : prospects.isError ? (
        <ErrorState error={prospects.error} />
      ) : prospects.data.items.length === 0 ? (
        <EmptyState>Aucun prospect ne correspond.</EmptyState>
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Prospects</caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Référence</th>
                  <th className="px-3 py-2">Prospect</th>
                  <th className="px-3 py-2">Activité</th>
                  <th className="px-3 py-2">Intérêt</th>
                  <th className="px-3 py-2">Agence</th>
                  <th className="px-3 py-2">Statut</th>
                </tr>
              </thead>
              <tbody>
                {prospects.data.items.map((p) => (
                  <tr key={p.id} className="border-cecaw-gray-100 border-t">
                    <td className="px-3 py-2 font-mono text-xs">
                      <Link className="text-cecaw-blue-900 underline" href={`/prospects/${p.id}`}>
                        {p.reference}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium">
                        {p.businessName ?? `${p.lastName} ${p.firstName}`}
                      </div>
                      {p.businessName && (
                        <div className="text-cecaw-gray-500 text-xs">
                          {p.lastName} {p.firstName}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">{p.activity ?? '—'}</td>
                    <td className="px-3 py-2">{p.interest ?? '—'}</td>
                    <td className="px-3 py-2">{p.agency.name}</td>
                    <td className="px-3 py-2">
                      <Badge tone={STATUS[p.status][1]}>{STATUS[p.status][0]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pagination
            page={prospects.data.page}
            pageSize={prospects.data.pageSize}
            total={prospects.data.total}
            onPage={setPage}
          />
        </>
      )}
    </div>
  );
}

export default function ProspectsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ProspectsList />
    </Suspense>
  );
}
