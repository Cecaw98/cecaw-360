import { useState } from 'react';
import { cn } from '../lib/cn';

/**
 * Emplacement du logo CECAW (§2.7) : aucun faux logo n'est dessiné.
 * Le fichier officiel fourni par CECAW se dépose dans `public/branding/logo.svg`
 * de chaque application ; tant qu'il est absent, un emplacement neutre est affiché.
 */
export function LogoSlot({
  src = '/branding/logo.svg',
  className,
  inverted = false,
}: {
  src?: string;
  className?: string;
  inverted?: boolean;
}) {
  const [missing, setMissing] = useState(false);
  if (missing) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded border border-dashed px-2 text-[10px] leading-tight',
          inverted ? 'border-white/50 text-white/80' : 'border-cecaw-gray-500 text-cecaw-gray-700',
          className,
        )}
        title="Déposer le logo officiel dans public/branding/logo.svg"
      >
        Logo CECAW
      </div>
    );
  }
  return <img src={src} alt="CECAW FINANCE S.A." className={className} onError={() => setMissing(true)} />;
}
