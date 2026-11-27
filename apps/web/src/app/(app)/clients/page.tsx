'use client';

import type { Paginated } from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';

interface ClientRow {
  id: string;
  sourceSystem: string;
  sourceClientId: string;
  displayName: string;
  clientType: string;
  status: string;
  agency: { name: string };
}

export default function ClientsPage() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const clients = useQuery({
    queryKey: ['clients', q, page],
    queryFn: () =>
      api.request<Paginated<ClientRow>>(`/clients${toQuery({ q, page, pageSize: 25 })}`),
    placeholderData: (p) => p,
  });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader
        title="Clients"
        description="Référentiel importé des systèmes bancaires (extractions de démonstration, lecture seule)."
        actions={
          <Link href="/prospects" className="text-cecaw-blue-700 text-sm underline">
            Voir les prospects
          </Link>
        }
      />
      <Input
        placeholder="Rechercher par nom ou identifiant source…"
        aria-label="Rechercher un client"
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            setQ(e.currentTarget.value.trim());
            setPage(1);
          }
        }}
      />
      {clients.isPending ? (
        <Loading />
      ) : clients.isError ? (
        <ErrorState error={clients.error} />
      ) : clients.data.items.length === 0 ? (
        <EmptyState>Aucun client ne correspond.</EmptyState>
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Clients</caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Client</th>
                  <th className="px-3 py-2">Source</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Agence</th>
                  <th className="px-3 py-2">Statut</th>
                </tr>
              </thead>
              <tbody>
                {clients.data.items.map((c) => (
                  <tr key={c.id} className="border-cecaw-gray-100 border-t">
                    <td className="px-3 py-2">
                      <Link href={`/clients/${c.id}`} className="text-cecaw-blue-700 font-medium">
                        {c.displayName}
                      </Link>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {c.sourceSystem} · {c.sourceClientId}
                    </td>
                    <td className="px-3 py-2">{c.clientType}</td>
                    <td className="px-3 py-2">{c.agency.name}</td>
                    <td className="px-3 py-2">
                      <Badge tone={c.status === 'ACTIF' ? 'success' : 'neutral'}>{c.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pagination
            page={clients.data.page}
            pageSize={clients.data.pageSize}
            total={clients.data.total}
            onPage={setPage}
          />
        </>
      )}
    </div>
  );
}
