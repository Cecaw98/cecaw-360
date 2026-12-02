'use client';
import { useState } from 'react';
import Link from 'next/link';
import { formatDateDouala } from '@cecaw/shared';
import { moneyText } from '@cecaw/ui';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
import { usePortfolio, usePortfolioStats } from '@/features/portfolio/api';
import { PageHeader, Loading, ErrorState } from '@/components/ui/states';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/form-controls';
import { Card } from '@/components/ui/card';
import { Pagination } from '@/components/ui/pagination';
import { Alert } from '@/components/ui/alert';
export default function PortfolioPage() {
  const { data } = useSession();
  const [q, setQ] = useState('');
  const [agencyId, setAgency] = useState('');
  const [late, setLate] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const read =
    can(data?.user.permissions ?? [], 'client', 'read') &&
    can(data?.user.permissions ?? [], 'loan', 'read');
  const filters = { q, agencyId, late, status };
  const loans = usePortfolio({ ...filters, page, pageSize: 20 }, read);
  const stats = usePortfolioStats(filters, read);
  const change = (fn: (v: string) => void) => (v: string) => {
    fn(v);
    setPage(1);
  };
  if (!read) return <Alert tone="danger">Vous n’avez pas accès au portefeuille de crédits.</Alert>;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title="Suivi du portefeuille"
        description="Dossiers de crédit des clients : encours de référence, retards, garanties et cautions liées."
      />
      <Alert>
        Les données bancaires sont consultables en lecture seule. Les encours proviennent
        d’extractions datées et ne constituent pas des soldes en temps réel.
      </Alert>
      {stats.isError ? (
        <ErrorState error={stats.error} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: 'Dossiers de la sélection', value: stats.data?.total ?? '…' },
            {
              label: 'Encours de référence',
              value: stats.data
                ? stats.data.outstandingBalance === null
                  ? 'Données non disponibles'
                  : moneyText(stats.data.outstandingBalance)
                : '…',
            },
            { label: 'Dossiers en retard', value: stats.data?.late ?? '…' },
          ].map((c) => (
            <Card key={c.label} className="p-4">
              <p className="text-xs text-cecaw-gray-700">{c.label}</p>
              <p className="mt-2 text-2xl font-bold text-cecaw-blue-900">{c.value}</p>
            </Card>
          ))}
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-4">
        <Input
          aria-label="Rechercher dans le portefeuille"
          placeholder="Client, référence crédit, code ou téléphone…"
          value={q}
          onChange={(e) => change(setQ)(e.target.value)}
        />
        <Select
          aria-label="Agence du portefeuille"
          value={agencyId}
          onChange={(e) => change(setAgency)(e.target.value)}
        >
          <option value="">Toutes mes agences</option>
          {data?.user.agencyScope.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Retard du crédit"
          value={late}
          onChange={(e) => change(setLate)(e.target.value)}
        >
          <option value="">Tous les dossiers</option>
          <option value="true">Avec retard</option>
          <option value="false">Sans retard</option>
        </Select>
        <Input
          aria-label="Statut du crédit"
          placeholder="Statut source (ex. SAIN, IMPAYE)…"
          value={status}
          onChange={(e) => change(setStatus)(e.target.value)}
        />
      </div>
      {loans.isPending ? (
        <Loading />
      ) : loans.isError ? (
        <ErrorState error={loans.error} />
      ) : (
        <>
          <p className="text-sm text-cecaw-gray-700">{loans.data.total} dossier(s) affiché(s)</p>
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-cecaw-gray-100 text-xs uppercase">
                <tr>
                  {[
                    'Client',
                    'Dossier de crédit',
                    'Agence',
                    'Statut',
                    'Encours de référence',
                    'Retard',
                    'Situation au',
                    '',
                  ].map((h, i) => (
                    <th className="p-3" key={i}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loans.data.items.map((l) => (
                  <tr className="border-b" key={l.id}>
                    <td className="p-3">
                      <Link
                        className="text-cecaw-blue-900 underline"
                        href={`/clients/${l.client.id}`}
                      >
                        {l.client.displayName}
                      </Link>
                      <p className="text-xs text-cecaw-gray-700">{l.client.sourceClientId}</p>
                    </td>
                    <td className="p-3 font-semibold">
                      {l.sourceLoanId}
                      <p className="text-xs font-normal">{l.sourceSystem}</p>
                    </td>
                    <td className="p-3">{l.client.agency.name}</td>
                    <td className="p-3">{l.loanStatus}</td>
                    <td className="whitespace-nowrap p-3">{moneyText(l.outstandingBalance)}</td>
                    <td
                      className={`p-3 ${l.daysPastDue > 0 ? 'font-semibold text-status-danger' : ''}`}
                    >
                      {l.daysPastDue} jour(s)
                    </td>
                    <td className="p-3">{formatDateDouala(l.snapshotAt)}</td>
                    <td className="p-3">
                      <Link
                        aria-label={`Consulter le dossier ${l.sourceLoanId}`}
                        className="inline-flex min-h-11 items-center rounded-md border px-3 text-cecaw-blue-900"
                        href={`/portfolio/${l.id}`}
                      >
                        Consulter
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loans.data.items.length && (
              <p className="p-4 text-sm">Aucun dossier dans cette sélection.</p>
            )}
          </Card>
          <Pagination page={page} pageSize={20} total={loans.data.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}
