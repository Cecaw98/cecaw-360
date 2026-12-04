'use client';

import {
  COUNTER_VERIFICATION_STATUSES,
  CONCLUSION_LABELS,
  MISSION_STATUS_LABELS,
  formatDateTimeDouala,
} from '@cecaw/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { OVERALL_LABELS, OVERALL_TONE, useVerifications } from '@/features/verifications/api';

function VerificationsList() {
  const router = useRouter();
  const params = useSearchParams();
  const status =
    COUNTER_VERIFICATION_STATUSES.find((candidate) => candidate === params.get('status')) ?? '';
  const overall =
    Object.keys(OVERALL_LABELS).find((candidate) => candidate === params.get('overall')) ?? '';
  const [page, setPage] = useState(1);
  const list = useVerifications({ status, overall, page });
  const setFilter = (key: 'status' | 'overall', value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete('page');
    setPage(1);
    router.replace(`/verifications?${next.toString()}`);
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <PageHeader
        title="Contre-vérifications"
        description="Contre-visites indépendantes de votre périmètre. Le constat initial n’est jamais modifié : les écarts sont calculés à part."
      />
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Select
          aria-label="Avancement"
          value={status}
          onChange={(e) => {
            setFilter('status', e.target.value);
          }}
        >
          <option value="">Toutes</option>
          <option value="DRAFT">À réaliser</option>
          <option value="SUBMITTED">Réalisées</option>
        </Select>
        <Select
          aria-label="Résultat"
          value={overall}
          onChange={(e) => {
            setFilter('overall', e.target.value);
          }}
        >
          <option value="">Tous résultats</option>
          {Object.entries(OVERALL_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </Card>
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} />
      ) : list.data.items.length === 0 ? (
        <EmptyState>
          Aucune contre-vérification. Elle se crée depuis un rapport soumis (« Contre-vérifier »).
        </EmptyState>
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Contre-vérifications</caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Mission contrôlée</th>
                  <th className="px-3 py-2">Agent initial</th>
                  <th className="px-3 py-2">Contrôleur</th>
                  <th className="px-3 py-2">Contre-visite</th>
                  <th className="px-3 py-2">Résultat</th>
                  <th className="px-3 py-2">Écarts à qualifier</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((v) => (
                  <tr key={v.id} className="border-cecaw-gray-100 border-t">
                    <td className="px-3 py-2">
                      <Link
                        href={`/verifications/${v.id}`}
                        className="text-cecaw-blue-700 font-mono text-xs"
                      >
                        {v.originalMission.reference}
                      </Link>
                      <div className="text-xs">{v.originalMission.title}</div>
                      <div className="text-cecaw-gray-700 text-xs">{v.agency.name}</div>
                    </td>
                    <td className="px-3 py-2">{v.originalAuthor.name}</td>
                    <td className="px-3 py-2">{v.verifier.name}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {v.verificationMission ? (
                        <>
                          <span className="font-mono text-xs">
                            {v.verificationMission.reference}
                          </span>
                          <div className="text-xs">
                            {MISSION_STATUS_LABELS[v.verificationMission.status]}
                            {v.verificationMission.scheduledStartAt &&
                              ` · ${formatDateTimeDouala(v.verificationMission.scheduledStartAt)}`}
                          </div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {v.overall ? (
                        <Badge tone={OVERALL_TONE[v.overall]}>{OVERALL_LABELS[v.overall]}</Badge>
                      ) : (
                        <Badge>À réaliser</Badge>
                      )}
                      {v.conclusion && (
                        <div className="text-cecaw-gray-700 mt-1 text-xs">
                          {CONCLUSION_LABELS[v.conclusion] ?? v.conclusion}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {v.status === 'SUBMITTED' ? (
                        v.toQualify > 0 ? (
                          <Badge tone="warning">{v.toQualify} à qualifier</Badge>
                        ) : (
                          <span className="text-cecaw-gray-700 text-xs">Tous qualifiés</span>
                        )
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pagination
            page={list.data.page}
            pageSize={list.data.pageSize}
            total={list.data.total}
            onPage={setPage}
          />
        </>
      )}
    </div>
  );
}

export default function VerificationsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <VerificationsList />
    </Suspense>
  );
}
