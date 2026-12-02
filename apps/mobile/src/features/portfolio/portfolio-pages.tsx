import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  grantedScope,
  formatDateDouala,
  type PortfolioLoan,
  type PortfolioLoanSummary,
  type Paginated,
} from '@cecaw/shared';
import { ClientLoans, moneyText } from '@cecaw/ui';
import { useSession } from '@/features/auth/use-session';
import { useDeclareGuarantee } from '@/features/guarantees/use-declare-guarantee';
import { api } from '@/services/api';
const field = 'min-h-11 w-full rounded-md border bg-white px-3 text-sm';
function usePortfolioAccess() {
  const { data } = useSession();
  return (
    !!grantedScope(data?.user.permissions ?? [], 'loan', 'read') &&
    !!grantedScope(data?.user.permissions ?? [], 'client', 'read')
  );
}
export function PortfolioPage() {
  const read = usePortfolioAccess();
  const [q, setQ] = useState('');
  const [late, setLate] = useState('');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['mobile-portfolio', q, late, page],
    enabled: read,
    queryFn: () =>
      api.request<Paginated<PortfolioLoanSummary>>(
        `/portfolio/loans?q=${encodeURIComponent(q)}${late ? '&late=' + late : ''}&page=${page}&pageSize=20`,
      ),
  });
  if (!read) return <p role="alert">Vous n’avez pas accès au portefeuille.</p>;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-cecaw-blue-900">Suivi du portefeuille</h1>
      <p className="text-xs">
        Crédits des clients de vos agences autorisées. Données de référence datées, en lecture seule
        et consultables en ligne.
      </p>
      <label className="text-sm">
        Rechercher un crédit
        <input
          className={field}
          placeholder="Client ou référence du crédit"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      </label>
      <select
        className={field}
        aria-label="Retard du crédit"
        value={late}
        onChange={(e) => {
          setLate(e.target.value);
          setPage(1);
        }}
      >
        <option value="">Tous les dossiers</option>
        <option value="true">Avec retard</option>
        <option value="false">Sans retard</option>
      </select>
      {query.isPending ? (
        <p role="status">Chargement du portefeuille…</p>
      ) : query.isError ? (
        <p role="alert">{query.error.message}</p>
      ) : (
        <>
          <p className="text-sm">{query.data.total} dossier(s)</p>
          {query.data.items.map((l) => (
            <Link
              key={l.id}
              to={`/portfolio/${l.id}`}
              className="flex flex-col gap-2 rounded-xl border bg-white p-4"
            >
              <strong className="text-cecaw-blue-900">{l.client.displayName}</strong>
              <span className="text-sm">
                {l.sourceLoanId} · {l.loanStatus}
              </span>
              <span className="text-sm">
                {moneyText(l.outstandingBalance)} · {l.daysPastDue} jour(s) de retard
              </span>
              <span className="text-xs">
                {l.client.agency.name} · Situation au {formatDateDouala(l.snapshotAt)}
              </span>
              <span className="text-sm underline">
                Consulter le crédit, les garanties et cautions
              </span>
            </Link>
          ))}
          {!query.data.items.length && <p>Aucun dossier dans cette sélection.</p>}
          <nav
            aria-label="Pagination du portefeuille"
            className="flex items-center justify-between"
          >
            <button
              className="min-h-11 px-2 underline"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Précédent
            </button>
            <span className="text-xs">Page {page}</span>
            <button
              className="min-h-11 px-2 underline"
              disabled={page * 20 >= query.data.total}
              onClick={() => setPage(page + 1)}
            >
              Suivant
            </button>
          </nav>
        </>
      )}
    </section>
  );
}
export function PortfolioLoanPage() {
  const { id = '' } = useParams();
  const read = usePortfolioAccess();
  const query = useQuery({
    queryKey: ['mobile-portfolio-loan', id],
    enabled: read,
    queryFn: () => api.request<PortfolioLoan>(`/portfolio/loans/${id}`),
  });
  const declare = useDeclareGuarantee();
  if (!read) return <p role="alert">Vous n’avez pas accès à ce dossier.</p>;
  return (
    <section className="flex flex-col gap-4">
      <Link className="min-h-11 py-2 text-sm underline" to="/portfolio">
        ← Suivi du portefeuille
      </Link>
      {query.isPending ? (
        <p role="status">Chargement du crédit…</p>
      ) : query.isError ? (
        <p role="alert">{query.error.message}</p>
      ) : (
        <>
          <h1 className="text-xl font-bold text-cecaw-blue-900">
            Dossier de crédit {query.data.sourceLoanId}
          </h1>
          <p className="text-sm">
            {query.data.client.displayName} · {query.data.client.agency.name}
          </p>
          {declare.form}
          <ClientLoans
            loans={[query.data]}
            onAddGuarantee={declare.onAddGuarantee}
            onAddGuarantor={declare.onAddGuarantor}
          />
          <Link
            className="min-h-11 rounded-md border bg-white p-3 text-sm underline"
            to={`/clients/${query.data.client.id}`}
          >
            Fiche client et localisations
          </Link>
        </>
      )}
    </section>
  );
}
