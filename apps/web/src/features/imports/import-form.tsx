'use client';

import {
  ApiClientError,
  IMPORT_ENTITY_LABELS,
  IMPORT_ENTITY_TYPES,
  IMPORT_FICTITIOUS_MARKER,
  IMPORT_SOURCE_SYSTEMS,
  type ImportEntityType,
  type ImportRequest,
  type ImportSourceSystem,
  doualaDayKey,
} from '@cecaw/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useExecuteImport, usePreviewImport } from './api';

const errorOf = (e: unknown) =>
  e instanceof ApiClientError ? e.message : 'Une erreur est survenue. Réessayez dans un instant.';

/**
 * Import en deux temps : vérification (aperçu, aucune écriture), puis import. Toute modification
 * du formulaire annule l'aperçu, pour qu'on n'importe jamais autre chose que ce qu'on a vérifié.
 */
export function ImportForm({ demoMode }: { demoMode: boolean }) {
  const router = useRouter();
  const today = doualaDayKey(new Date());
  const [sourceSystem, setSource] = useState<ImportSourceSystem>('CLOUDBANK');
  const [entityType, setEntity] = useState<ImportEntityType>('CLIENT');
  const [snapshotDate, setDate] = useState(today);
  const [file, setFile] = useState<{ name: string; content: string } | null>(null);
  const preview = usePreviewImport();
  const execute = useExecuteImport();

  function changed<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      preview.reset();
      execute.reset();
    };
  }

  function request(): ImportRequest | null {
    if (!file) return null;
    return {
      sourceSystem,
      entityType,
      snapshotDate,
      filename: file.name,
      format: file.name.toLowerCase().endsWith('.json') ? 'JSON' : 'CSV',
      content: file.content,
    };
  }

  const p = preview.data;
  const canImport = !!p && !p.alreadyImported && p.validRows > 0 && !execute.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Nouvel import</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-cecaw-gray-700 text-sm">
          Extraction en lecture seule : CECAW 360 n’écrit jamais dans les systèmes bancaires. Un
          même fichier ne s’importe qu’une fois ; rien n’est supprimé.
          {demoMode && (
            <>
              {' '}
              Mode démonstration : le fichier doit commencer par la ligne «{' '}
              <code>{IMPORT_FICTITIOUS_MARKER}</code> ».
            </>
          )}
        </p>
        <div className="grid gap-3 md:grid-cols-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="imp-source">Système source</Label>
            <Select
              id="imp-source"
              value={sourceSystem}
              onChange={(e) => changed(setSource)(e.target.value as ImportSourceSystem)}
            >
              {IMPORT_SOURCE_SYSTEMS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="imp-entity">Données</Label>
            <Select
              id="imp-entity"
              value={entityType}
              onChange={(e) => changed(setEntity)(e.target.value as ImportEntityType)}
            >
              {IMPORT_ENTITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {IMPORT_ENTITY_LABELS[t]}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="imp-date">Date d’arrêté</Label>
            <Input
              id="imp-date"
              type="date"
              max={today}
              value={snapshotDate}
              onChange={(e) => changed(setDate)(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="imp-file">Fichier (CSV « ; » ou JSON)</Label>
            <Input
              id="imp-file"
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="py-1.5"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                changed(setFile)(f ? { name: f.name, content: await f.text() } : null);
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={!file || preview.isPending}
            onClick={() => {
              const body = request();
              if (body) preview.mutate(body);
            }}
          >
            {preview.isPending ? 'Vérification…' : 'Vérifier le fichier'}
          </Button>
          <Button
            disabled={!canImport}
            onClick={() => {
              const body = request();
              if (body)
                execute.mutate(body, { onSuccess: (batch) => router.push(`/imports/${batch.id}`) });
            }}
          >
            {execute.isPending ? 'Import en cours…' : 'Importer'}
          </Button>
        </div>

        {preview.isError && <Alert tone="danger">{errorOf(preview.error)}</Alert>}
        {execute.isError && <Alert tone="danger">{errorOf(execute.error)}</Alert>}
        {p && (
          <section aria-label="Résultat de la vérification" className="flex flex-col gap-2">
            {p.alreadyImported ? (
              <Alert tone="warning">
                Ce fichier a déjà été importé : un nouvel import serait refusé.
              </Alert>
            ) : (
              <Alert tone={p.rejectedRows ? 'warning' : 'info'}>
                {p.totalRows} ligne(s) lue(s) : {p.created} à créer, {p.updated} à mettre à jour,{' '}
                {p.rejectedRows} rejetée(s). Aucune donnée n’a encore été enregistrée.
              </Alert>
            )}
            {p.rejects.length > 0 && (
              <table className="w-full text-left text-sm">
                <caption className="text-cecaw-gray-700 pb-1 text-left text-xs">
                  Lignes rejetées{p.rejectedRows > p.rejects.length ? ' (100 premières)' : ''}
                </caption>
                <thead className="text-cecaw-gray-700 text-xs uppercase">
                  <tr>
                    <th className="py-1 pr-3">Ligne</th>
                    <th className="py-1 pr-3">Code</th>
                    <th className="py-1">Motif</th>
                  </tr>
                </thead>
                <tbody>
                  {p.rejects.map((r) => (
                    <tr key={r.rowNumber} className="border-cecaw-gray-100 border-t">
                      <td className="py-1 pr-3">{r.rowNumber}</td>
                      <td className="py-1 pr-3 font-mono text-xs">{r.errorCode}</td>
                      <td className="py-1">{r.errorMessage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </CardContent>
    </Card>
  );
}
