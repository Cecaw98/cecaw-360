'use client';

import {
  IMPORT_ENTITY_LABELS,
  IMPORT_STATUS_LABELS,
  type ImportEntityType,
  formatDateTimeDouala,
} from '@cecaw/shared';
import Link from 'next/link';
import { use, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useImport, useImportRejects } from '@/features/imports/api';

export default function ImportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [page, setPage] = useState(1);
  const batch = useImport(id);
  const rejects = useImportRejects(id, page);

  if (batch.isPending) return <Loading />;
  if (batch.isError) return <ErrorState error={batch.error} />;
  const b = batch.data;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader
        title={`Import ${b.filename}`}
        description={`${b.sourceSystem} · ${IMPORT_ENTITY_LABELS[b.entityType as ImportEntityType] ?? b.entityType} · arrêté du ${b.snapshotDate.split('-').reverse().join('/')}`}
        actions={
          <Link href="/imports" className="text-cecaw-blue-700 text-sm hover:underline">
            ← Tous les imports
          </Link>
        }
      />
      <Card>
        <CardContent className="grid gap-3 text-sm md:grid-cols-4">
          <div>
            <div className="text-cecaw-gray-700 text-xs">Statut</div>
            <div className="font-semibold">{IMPORT_STATUS_LABELS[b.status]}</div>
          </div>
          <div>
            <div className="text-cecaw-gray-700 text-xs">Lignes importées</div>
            <div className="font-semibold">{b.importedCount}</div>
          </div>
          <div>
            <div className="text-cecaw-gray-700 text-xs">Lignes rejetées</div>
            <div className="font-semibold">{b.rejectedCount}</div>
          </div>
          <div>
            <div className="text-cecaw-gray-700 text-xs">Exécution</div>
            <div>
              {formatDateTimeDouala(b.startedAt)}
              {b.createdBy ? ` · ${b.createdBy}` : ''}
            </div>
          </div>
          <div className="md:col-span-4">
            <div className="text-cecaw-gray-700 text-xs">Empreinte SHA-256 du fichier</div>
            <div className="font-mono text-xs break-all">{b.checksum}</div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Lignes rejetées</CardTitle>
          <p className="text-cecaw-gray-700 text-xs">
            Seules les lignes des agences de votre périmètre sont affichées.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {rejects.isPending ? (
            <Loading />
          ) : rejects.isError ? (
            <ErrorState error={rejects.error} />
          ) : rejects.data.items.length === 0 ? (
            <div className="p-4">
              <EmptyState>Aucune ligne rejetée dans votre périmètre.</EmptyState>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-cecaw-gray-700 bg-cecaw-gray-100 text-xs uppercase">
                <tr>
                  <th className="px-4 py-2">Ligne</th>
                  <th className="px-4 py-2">Code</th>
                  <th className="px-4 py-2">Motif</th>
                  <th className="px-4 py-2">Contenu</th>
                </tr>
              </thead>
              <tbody>
                {rejects.data.items.map((r) => (
                  <tr key={r.id} className="border-cecaw-gray-100 border-t align-top">
                    <td className="px-4 py-2">{r.rowNumber}</td>
                    <td className="px-4 py-2 font-mono text-xs">{r.errorCode}</td>
                    <td className="px-4 py-2">{r.errorMessage}</td>
                    <td className="text-cecaw-gray-700 px-4 py-2 text-xs">
                      {r.payload
                        ? Object.entries(r.payload)
                            .map(([k, v]) => `${k} : ${String(v)}`)
                            .join(' · ')
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
      {rejects.data && (
        <Pagination
          page={page}
          pageSize={rejects.data.pageSize}
          total={rejects.data.total}
          onPage={setPage}
        />
      )}
    </div>
  );
}
