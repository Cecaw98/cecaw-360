'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { useSession } from '@/features/auth/use-session';

/** Zone authentifiée : sans session valide confirmée par le serveur, retour à la connexion. */
export default function AuthenticatedLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const session = useSession();

  useEffect(() => {
    if (session.isSuccess && session.data === null) router.replace('/login');
  }, [session.isSuccess, session.data, router]);

  if (session.isError) {
    return (
      <div className="p-6">
        <Alert tone="danger">
          {session.error instanceof Error
            ? session.error.message
            : 'Impossible de joindre le serveur.'}
        </Alert>
      </div>
    );
  }
  if (!session.data) {
    return (
      <div className="text-cecaw-gray-700 p-6 text-sm" role="status">
        Chargement de la session…
      </div>
    );
  }
  return <AppShell session={session.data}>{children}</AppShell>;
}
