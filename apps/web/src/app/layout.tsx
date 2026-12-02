import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../styles/globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: { default: 'CECAW 360', template: '%s — CECAW 360' },
  description: 'Suivi et pilotage des activités terrain — CECAW FINANCE S.A.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  // Les extensions de correction peuvent ajouter des attributs à <html> avant React.
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
