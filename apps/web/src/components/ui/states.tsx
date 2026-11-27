import { ApiClientError } from '@cecaw/shared';
import type { ReactNode } from 'react';
import { Alert } from './alert';

/** États de chargement, d'erreur et vides homogènes (§2.7). */
export function Loading({ label = 'Chargement…' }: { label?: string }) {
  return (
    <p role="status" className="text-cecaw-gray-700 py-6 text-center text-sm">
      {label}
    </p>
  );
}

export function ErrorState({ error }: { error: unknown }) {
  const message =
    error instanceof ApiClientError
      ? error.message
      : 'Une erreur est survenue. Réessayez dans un instant.';
  return <Alert tone="danger">{message}</Alert>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="border-cecaw-gray-300 text-cecaw-gray-700 rounded-md border border-dashed bg-white px-4 py-8 text-center text-sm">
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-cecaw-blue-900 text-2xl font-bold">{title}</h1>
        {description && <p className="text-cecaw-gray-700 text-sm">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
