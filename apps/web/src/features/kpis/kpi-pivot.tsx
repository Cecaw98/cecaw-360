'use client';

import {
  KPI_CODES,
  KPI_PIVOT_DIMENSIONS,
  KPI_PIVOT_DIMENSION_LABELS,
  KPI_PIVOT_STATUS_LABELS,
  type KpiCode,
  type KpiPivotCell,
  type KpiPivotDimension,
  type KpiPivotResponse,
} from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Label } from '@/components/ui/label';
import { ErrorState, Loading } from '@/components/ui/states';
import { useSession } from '@/features/auth/use-session';
import { ExportButton } from '@/features/exports/download';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';
import { can } from '@/lib/permissions';

const formatValue = (c: KpiPivotCell, unit: 'PERCENT' | 'COUNT') =>
  c.status !== 'OK' || c.value === null
    ? KPI_PIVOT_STATUS_LABELS[c.status]
    : unit === 'PERCENT'
      ? `${c.value.toLocaleString('fr-FR')} %`
      : c.value.toLocaleString('fr-FR');

function Cell({ cell, unit }: { cell: KpiPivotCell | undefined; unit: 'PERCENT' | 'COUNT' }) {
  if (!cell) return <td className="px-3 py-2" />;
  const ok = cell.status === 'OK' && cell.value !== null;
  const detail =
    cell.status === 'NON_VENTILABLE'
      ? null
      : `${cell.numerator ?? '—'} / ${cell.denominator ?? '—'}`;
  return (
    <td
      className="px-3 py-2 text-right align-top"
      title={[detail && `Numérateur / dénominateur : ${detail}`, cell.explanation]
        .filter(Boolean)
        .join('\n')}
    >
      <span
        className={
          ok
            ? 'font-semibold whitespace-nowrap'
            : 'text-cecaw-gray-700 inline-block max-w-[7rem] text-xs italic'
        }
      >
        {formatValue(cell, unit)}
      </span>
      {detail && (
        <span className="text-cecaw-gray-700 block text-xs whitespace-nowrap">{detail}</span>
      )}
    </td>
  );
}

/**
 * Tableau croisé K01–K10 (D-041) : lignes au choix, total recalculé côté serveur sur l'ensemble
 * (jamais une somme des lignes). Aucune couleur de performance : aucun seuil n'est homologué.
 */
export function KpiPivot({ filters }: { filters: Record<string, string> }) {
  const { data: session } = useSession();
  const [rows, setRows] = useState<KpiPivotDimension>('agency');
  const [hidden, setHidden] = useState<KpiCode[]>([]);
  const query = { ...filters, rows };
  // Calcul unique des dix indicateurs ; masquer une colonne ne relance aucun calcul.
  const pivot = useQuery({
    queryKey: ['kpi-pivot', query],
    queryFn: () => api.request<KpiPivotResponse>(`/dashboard/kpis/pivot${toQuery(query)}`),
  });
  const columns = pivot.data?.columns.filter((c) => !hidden.includes(c.code)) ?? [];
  const canExport = can(session?.user.permissions ?? [], 'export', 'create');

  return (
    <div className="flex flex-col gap-3">
      <Card className="flex flex-wrap items-end gap-4 p-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="pivot-rows">Lignes</Label>
          <Select
            id="pivot-rows"
            className="w-48"
            value={rows}
            onChange={(e) => setRows(e.target.value as KpiPivotDimension)}
          >
            {KPI_PIVOT_DIMENSIONS.map((d) => (
              <option key={d} value={d}>
                {KPI_PIVOT_DIMENSION_LABELS[d]}
              </option>
            ))}
          </Select>
        </div>
        <fieldset className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
          <legend className="mb-1 text-sm font-medium">Indicateurs affichés</legend>
          {KPI_CODES.map((c) => (
            <label key={c} className="flex items-center gap-1">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={!hidden.includes(c)}
                onChange={(e) =>
                  setHidden((h) => (e.target.checked ? h.filter((x) => x !== c) : [...h, c]))
                }
              />
              {c}
            </label>
          ))}
        </fieldset>
        {canExport && (
          <div className="ml-auto">
            <ExportButton
              kind="kpi-pivot"
              query={query}
              label="Exporter le tableau (CSV, K01 à K10)"
            />
          </div>
        )}
      </Card>
      {hidden.length === KPI_CODES.length ? (
        <p className="text-cecaw-gray-700 text-sm">Cochez au moins un indicateur.</p>
      ) : pivot.isPending ? (
        <Loading label="Calcul du tableau croisé…" />
      ) : pivot.isError ? (
        <ErrorState error={pivot.error} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="text-cecaw-gray-700 px-4 py-2 text-left text-xs">
              Indicateurs par {KPI_PIVOT_DIMENSION_LABELS[pivot.data.dimension].toLowerCase()} —
              valeur puis numérateur / dénominateur. Le total est recalculé sur l’ensemble, il n’est
              pas la somme des lignes.
              {pivot.data.snapshotDate &&
                ` Snapshot des impayés : ${pivot.data.snapshotDate.split('-').reverse().join('/')}.`}
            </caption>
            <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-xs">
              <tr>
                <th
                  scope="col"
                  className="bg-cecaw-gray-100 sticky left-0 min-w-[11rem] px-3 py-2 text-left"
                >
                  {KPI_PIVOT_DIMENSION_LABELS[pivot.data.dimension]}
                </th>
                {columns.map((c) => (
                  <th
                    key={c.code}
                    scope="col"
                    className="px-3 py-2 text-right font-semibold"
                    title={`${c.name} — ${c.formula}`}
                  >
                    {c.code}
                    <span className="block font-normal normal-case">{c.name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pivot.data.rows.length === 0 && (
                <tr>
                  <td colSpan={columns.length + 1} className="text-cecaw-gray-700 px-3 py-4">
                    Aucune ligne pour ces filtres.
                  </td>
                </tr>
              )}
              {pivot.data.rows.map((r) => (
                <tr key={r.key} className="border-cecaw-gray-100 border-t">
                  <th
                    scope="row"
                    className="sticky left-0 bg-white px-3 py-2 text-left font-medium"
                  >
                    {r.label}
                  </th>
                  {columns.map((c) => (
                    <Cell key={c.code} cell={r.cells[c.code]} unit={c.unit} />
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-cecaw-blue-900 bg-cecaw-blue-50 border-t-2">
                <th
                  scope="row"
                  className="bg-cecaw-blue-50 text-cecaw-blue-900 sticky left-0 px-3 py-2 text-left"
                >
                  Total (recalculé)
                </th>
                {columns.map((c) => (
                  <Cell key={c.code} cell={pivot.data.total.cells[c.code]} unit={c.unit} />
                ))}
              </tr>
            </tfoot>
          </table>
        </Card>
      )}
    </div>
  );
}
