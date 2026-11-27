import { DEMO_BANNER_TEXT, type AppMode } from '@cecaw/shared';

/**
 * Bandeau de démonstration (§5.4). Affiché dès que le mode n'est pas PRODUCTION,
 * y compris tant que le mode n'est pas encore connu.
 */
export function DemoBanner({ mode }: { mode: AppMode | null }) {
  if (mode === 'PRODUCTION') return null;
  return (
    <div
      role="status"
      className="bg-cecaw-yellow text-cecaw-blue-900 w-full px-3 py-1 text-center text-xs font-bold tracking-wide"
    >
      {DEMO_BANNER_TEXT}
    </div>
  );
}
