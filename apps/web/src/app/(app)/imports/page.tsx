'use client';

import {
  IMPORT_ENTITY_LABELS,
  IMPORT_STATUS_LABELS,
  type ImportEntityType,
  formatDateTimeDouala,
} from '@cecaw/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useSession } from '@/features/auth/use-session';
import { useImports } from '@/features/imports/api';
import { ImportForm } from '@/features/imports/import-form';
import { ImportTemplates } from '@/features/imports/import-templates';
import { can } from '@/lib/permissions';

export default function ImportsPage() {
  const { data: session } = useSession();
  const [page, setPage] = useState(1);
  const imports = useImports(page);
  const canExecute = can(session?.user.permissions ?? [], 'import', 'execute');

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader
        title="Imports des référentiels"
        description="Extractions contrôlées des systèmes bancaires (clients, crédits, snapshot des débiteurs). Contrat de données provisoire, à valider avec la DSI."
      />
      {canExecute && session && <ImportForm demoMode={session.appMode === 'DEMO'} />}
      {session && <ImportTemplates demoMode={session.appMode === 'DEMO'} />}

      <h2 className="text-cecaw-blue-900 text-lg font-semibold">Historique</h2>
      {imports.isPending ? (
        <Loading />
      ) : imports.isError ? (
        <ErrorState error={imports.error} />
      ) : imports.data.items.length === 0 ? (
        <EmptyState>Aucun import.</EmptyState>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-cecaw-gray-700 bg-cecaw-gray-100 text-xs uppercase">
              <tr>
                <th className="px-4 py-2">Fichier</th>
                <th className="px-4 py-2">Source</th>
                <th className="px-4 py-2">Données</th>
                <th className="px-4 py-2">Arrêté</th>
                <th className="px-4 py-2">Importées</th>
                <th className="px-4 py-2">Rejetées</th>
                <th className="px-4 py-2">Statut</th>
                <th className="px-4 py-2">Exécution</th>
              </tr>
            </thead>
            <tbody>
              {imports.data.items.map((b) => (
                <tr key={b.id} className="border-cecaw-gray-100 border-t">
                  <td className="px-4 py-2">
                    <Link href={`/imports/${b.id}`} className="text-cecaw-blue-700 hover:underline">
                      {b.filename}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{b.sourceSystem}</td>
                  <td className="px-4 py-2">
                    {IMPORT_ENTITY_LABELS[b.entityType as ImportEntityType] ?? b.entityType}
                  </td>
                  <td className="px-4 py-2">{b.snapshotDate.split('-').reverse().join('/')}</td>
                  <td className="px-4 py-2">{b.importedCount}</td>
                  <td className="px-4 py-2">{b.rejectedCount}</td>
                  <td className="px-4 py-2">{IMPORT_STATUS_LABELS[b.status]}</td>
                  <td className="text-cecaw-gray-700 px-4 py-2 text-xs">
                    {formatDateTimeDouala(b.startedAt)}
                    {b.createdBy ? ` · ${b.createdBy}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {imports.data && (
        <Pagination
          page={page}
          pageSize={imports.data.pageSize}
          total={imports.data.total}
          onPage={setPage}
        />
      )}
    </div>
  );
}
