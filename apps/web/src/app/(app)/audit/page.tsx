'use client';

import { formatDateTimeDouala } from '@cecaw/shared';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useAuditActions, useAuditEvents, useAuditIntegrity } from '@/features/admin/api';

const json = (v: unknown) => (v === null || v === undefined ? '—' : JSON.stringify(v, null, 1));

export default function AuditPage() {
  const [action, setAction] = useState('');
  const [entityId, setEntityId] = useState('');
  const [page, setPage] = useState(1);
  const events = useAuditEvents({ action, entityId: entityId.trim(), page, pageSize: 50 });
  const actions = useAuditActions();
  const integrity = useAuditIntegrity();

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader
        title="Journal d’audit"
        description="Événements de votre périmètre, en ajout seul et chaînés par empreintes SHA-256. Les événements sans agence ne sont visibles que d’un périmètre couvrant toutes les agences."
        actions={
          <Button
            variant="secondary"
            onClick={() => integrity.mutate()}
            disabled={integrity.isPending}
          >
            {integrity.isPending ? 'Vérification…' : 'Vérifier l’intégrité de la chaîne'}
          </Button>
        }
      />
      {integrity.data &&
        (integrity.data.valid ? (
          <Alert tone="info">
            Chaîne intègre : toutes les empreintes ont été recalculées sans écart (
            {formatDateTimeDouala(integrity.data.checkedAt)}).
          </Alert>
        ) : (
          <Alert tone="danger">
            Chaîne rompue à l’événement n° {integrity.data.brokenAt?.sequence} :{' '}
            {integrity.data.brokenAt?.reason}.
          </Alert>
        ))}
      {integrity.isError && <ErrorState error={integrity.error} />}

      <div className="grid gap-3 md:grid-cols-3">
        <Select
          aria-label="Type d’action"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Toutes les actions</option>
          {actions.data?.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </Select>
        <Input
          className="md:col-span-2"
          placeholder="Identifiant de l’objet (facultatif)"
          aria-label="Identifiant de l’objet"
          value={entityId}
          onChange={(e) => {
            setEntityId(e.target.value);
            setPage(1);
          }}
        />
      </div>

      {events.isPending ? (
        <Loading />
      ) : events.isError ? (
        <ErrorState error={events.error} />
      ) : events.data.items.length === 0 ? (
        <EmptyState>Aucun événement.</EmptyState>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-cecaw-gray-700 bg-cecaw-gray-100 text-xs uppercase">
              <tr>
                <th className="px-4 py-2">N°</th>
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Action</th>
                <th className="px-4 py-2">Objet</th>
                <th className="px-4 py-2">Auteur</th>
                <th className="px-4 py-2">Agence</th>
                <th className="px-4 py-2">Détail</th>
              </tr>
            </thead>
            <tbody>
              {events.data.items.map((e) => (
                <tr key={e.sequence} className="border-cecaw-gray-100 border-t align-top">
                  <td className="px-4 py-2 font-mono text-xs">{e.sequence}</td>
                  <td className="px-4 py-2 text-xs whitespace-nowrap">
                    {formatDateTimeDouala(e.createdAt)}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs">{e.action}</td>
                  <td className="px-4 py-2 text-xs">
                    {e.entityType}
                    {e.entityId && (
                      <div className="text-cecaw-gray-700 break-all">{e.entityId}</div>
                    )}
                  </td>
                  <td className="px-4 py-2 text-xs">{e.actor?.label ?? 'Système'}</td>
                  <td className="px-4 py-2 text-xs">{e.agency?.name ?? '—'}</td>
                  <td className="px-4 py-2 text-xs">
                    {e.reason && <div>Motif : {e.reason}</div>}
                    {(e.before !== null || e.after !== null) && (
                      <details>
                        <summary className="text-cecaw-blue-700 cursor-pointer">
                          Avant / après
                        </summary>
                        <pre className="bg-cecaw-gray-100 mt-1 max-w-md overflow-x-auto rounded p-2 whitespace-pre-wrap">
                          {`Avant : ${json(e.before)}\nAprès : ${json(e.after)}`}
                        </pre>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {events.data && (
        <Pagination
          page={page}
          pageSize={events.data.pageSize}
          total={events.data.total}
          onPage={setPage}
        />
      )}
    </div>
  );
}
