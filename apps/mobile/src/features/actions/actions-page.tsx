import { useState } from 'react';
import { ActionCard } from './action-card';
import { useMyActions } from './api';

/** Actions à poursuivre de l'utilisateur (§1.7 point 6), les échues d'abord. */
export function ActionsPage() {
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const actions = useMyActions(tab === 'open');
  const items = actions.data?.items ?? [];
  const sorted =
    tab === 'open' ? [...items].sort((a, b) => Number(b.overdue) - Number(a.overdue)) : items;

  return (
    <section className="flex flex-col gap-3">
      <h1 className="text-cecaw-blue-900 text-xl font-bold">Mes actions</h1>
      <div role="tablist" className="bg-cecaw-gray-100 grid grid-cols-2 gap-1 rounded-lg p-1">
        {(['open', 'done'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`h-10 rounded-md text-sm font-semibold ${tab === t ? 'text-cecaw-blue-900 bg-white shadow' : 'text-cecaw-gray-700'}`}
          >
            {t === 'open' ? 'À faire' : 'Terminées'}
          </button>
        ))}
      </div>
      {actions.isPending ? (
        <p role="status" className="text-cecaw-gray-700 text-sm">
          Chargement…
        </p>
      ) : actions.isError ? (
        <p role="alert" className="text-status-danger text-sm">
          {actions.error instanceof Error ? actions.error.message : 'Actions indisponibles.'}
        </p>
      ) : sorted.length === 0 ? (
        <p className="text-cecaw-gray-700 text-sm">
          {tab === 'open' ? 'Aucune action à poursuivre.' : 'Aucune action terminée.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Actions">
          {sorted.map((a) => (
            <li key={a.id}>
              <ActionCard action={a} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
