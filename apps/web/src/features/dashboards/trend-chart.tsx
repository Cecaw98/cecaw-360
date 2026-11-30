'use client';

import { useId } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

/**
 * Palette catégorielle validée (contrôles de daltonisme réussis ; contraste < 3:1 pour les
 * séries 2 et 3 : la vue en tableau est donc toujours fournie). Ordre fixe, jamais recyclé.
 */
export const SERIES_COLORS = ['#2453A6', '#f47230', '#00b894'] as const;

export interface TrendSeries {
  key: string;
  label: string;
}

/** Évolution dans le temps : une seule échelle, lignes de 2 px, légende, infobulle, tableau. */
export function TrendChart({
  title,
  data,
  xKey,
  xLabel,
  series,
  formatX,
}: {
  title: string;
  data: Record<string, string | number>[];
  xKey: string;
  xLabel: string;
  series: TrendSeries[];
  formatX: (v: string) => string;
}) {
  const id = useId();
  return (
    <figure aria-labelledby={`${id}-t`} className="flex flex-col gap-2">
      <figcaption id={`${id}-t`} className="text-cecaw-blue-900 text-sm font-semibold">
        {title}
      </figcaption>
      <div className="h-64 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid stroke="#e5e7eb" vertical={false} />
            <XAxis
              dataKey={xKey}
              tickFormatter={formatX}
              tick={{ fontSize: 11, fill: '#4b5563' }}
              tickLine={false}
              axisLine={{ stroke: '#d1d5db' }}
              minTickGap={16}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: '#4b5563' }}
              tickLine={false}
              axisLine={false}
              width={36}
            />
            <Tooltip
              labelFormatter={(v) => formatX(String(v))}
              contentStyle={{ fontSize: 12, borderRadius: 6 }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {series.map((s, i) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="text-xs">
        <summary className="text-cecaw-blue-700 cursor-pointer">
          Voir les données en tableau
        </summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full">
            <caption className="sr-only">{title}</caption>
            <thead className="text-cecaw-gray-700 text-left">
              <tr>
                <th className="py-1 pr-2">{xLabel}</th>
                {series.map((s) => (
                  <th key={s.key} className="py-1 pr-2 text-right">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={String(d[xKey])} className="border-cecaw-gray-100 border-t">
                  <td className="py-0.5 pr-2">{formatX(String(d[xKey]))}</td>
                  {series.map((s) => (
                    <td key={s.key} className="py-0.5 pr-2 text-right">
                      {d[s.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
