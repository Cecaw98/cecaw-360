'use client';

import {
  IMPORT_ENTITY_LABELS,
  IMPORT_ENTITY_TYPES,
  IMPORT_FORMATS,
  type ImportEntityType,
  type ImportFormat,
  buildImportTemplate,
  importColumnDocs,
} from '@cecaw/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Label } from '@/components/ui/label';

function download(entity: ImportEntityType, format: ImportFormat, example: boolean) {
  const t = buildImportTemplate(entity, format, { example });
  const url = URL.createObjectURL(new Blob([t.content], { type: t.mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = t.filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Modèles de chargement (D-039) : générés dans le navigateur depuis le contrat partagé, ils ne
 * contiennent aucune donnée de la base. En DEMO, une ligne d'exemple fictive est proposée.
 */
export function ImportTemplates({ demoMode }: { demoMode: boolean }) {
  const [entity, setEntity] = useState<ImportEntityType>('CLIENT');
  const [example, setExample] = useState(demoMode);
  const docs = importColumnDocs(entity);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Modèles de chargement</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-cecaw-gray-700 text-sm">
          Téléchargez le modèle, complétez-le puis importez-le ci-dessus. CSV séparé par « ; »,
          encodé en UTF-8 ; une ligne par enregistrement. Les noms de colonnes sont ceux du
          contrat CECAW 360, pas ceux des systèmes bancaires (correspondance à établir avec la DSI).
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="tpl-entity">Modèle pour</Label>
            <Select
              id="tpl-entity"
              className="w-56"
              value={entity}
              onChange={(e) => setEntity(e.target.value as ImportEntityType)}
            >
              {IMPORT_ENTITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {IMPORT_ENTITY_LABELS[t]}
                </option>
              ))}
            </Select>
          </div>
          {demoMode && (
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={example}
                onChange={(e) => setExample(e.target.checked)}
              />
              Inclure une ligne d’exemple fictive
            </label>
          )}
          {IMPORT_FORMATS.map((format) => (
            <Button
              key={format}
              type="button"
              variant="secondary"
              onClick={() => download(entity, format, demoMode && example)}
            >
              Télécharger le modèle {format}
            </Button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="text-cecaw-gray-700 pb-2 text-left text-xs">
              Dictionnaire des colonnes — {IMPORT_ENTITY_LABELS[entity]}
            </caption>
            <thead className="text-cecaw-gray-700 bg-cecaw-gray-100 text-xs uppercase">
              <tr>
                <th className="px-3 py-2">Colonne</th>
                <th className="px-3 py-2">Obligatoire</th>
                <th className="px-3 py-2">Format</th>
                <th className="px-3 py-2">Description</th>
                <th className="px-3 py-2">Exemple fictif</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.name} className="border-cecaw-gray-100 border-t align-top">
                  <td className="px-3 py-2 font-mono text-xs">{d.name}</td>
                  <td className="px-3 py-2">{d.required ? 'Oui' : 'Non'}</td>
                  <td className="px-3 py-2">{d.format}</td>
                  <td className="px-3 py-2">{d.description}</td>
                  <td className="text-cecaw-gray-700 px-3 py-2 font-mono text-xs">{d.example}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
