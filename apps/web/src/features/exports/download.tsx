'use client';

import { ApiClientError, type ExportKind } from '@cecaw/shared';
import { FileDown } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { toQuery } from '@/features/missions/api';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/**
 * Télécharge un export (cookies httpOnly, aucun jeton manipulé par la page). Le serveur applique
 * le périmètre et journalise l'export ; un refus est affiché tel quel.
 */
export async function downloadExport(
  kind: ExportKind,
  format: 'csv' | 'pdf',
  query: Record<string, string | undefined>,
) {
  const res = await fetch(`${API_URL}/api/v1/exports/${kind}.${format}${toQuery(query)}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? 'Export impossible.');
  }
  const name =
    /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
    `${kind}.${format}`;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { name, rows: Number(res.headers.get('x-export-rows') ?? 0) };
}

export function ExportButton({
  kind,
  format = 'csv',
  query = {},
  label,
}: {
  kind: ExportKind;
  format?: 'csv' | 'pdf';
  query?: Record<string, string | undefined>;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant="secondary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setMessage(null);
          downloadExport(kind, format, query)
            .then((r) => setMessage(`${r.name} : ${r.rows} ligne(s).`))
            .catch((e: unknown) =>
              setMessage(
                e instanceof ApiClientError || e instanceof Error
                  ? e.message
                  : 'Export impossible.',
              ),
            )
            .finally(() => setBusy(false));
        }}
      >
        <FileDown className="size-4" aria-hidden />
        {busy ? 'Export…' : (label ?? `Exporter (${format.toUpperCase()})`)}
      </Button>
      {message && (
        <span role="status" className="text-cecaw-gray-700 text-xs">
          {message}
        </span>
      )}
    </span>
  );
}
