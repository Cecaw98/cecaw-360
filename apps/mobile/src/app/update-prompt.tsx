import { useRegisterSW } from 'virtual:pwa-register/react';

/** Nouvelle version disponible : l'agent choisit le moment de la mise à jour (aucune perte de saisie). */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  if (!needRefresh) return null;
  return (
    <div
      role="status"
      className="bg-cecaw-blue-900 fixed inset-x-3 bottom-3 z-50 flex items-center gap-3 rounded-lg p-3 text-sm text-white shadow-lg"
    >
      <span className="flex-1">Une nouvelle version de l’application est disponible.</span>
      <button
        type="button"
        className="bg-cecaw-yellow text-cecaw-blue-900 rounded px-3 py-1.5 font-semibold"
        onClick={() => updateServiceWorker(true)}
      >
        Mettre à jour
      </button>
      <button
        type="button"
        className="px-2 py-1.5 text-white/80"
        onClick={() => setNeedRefresh(false)}
      >
        Plus tard
      </button>
    </div>
  );
}
