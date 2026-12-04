'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DEMO_SUPERVISION_OBJECTIVE_REFERENCES, doualaDayKey } from '@cecaw/shared';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
type Row = { id: string; name: string; monthly: number; annual: number; scheduledDays: number };
export function SupervisionObjectives() {
  const [month, setMonth] = useState(() => doualaDayKey(new Date()).slice(0, 7));
  const valid = /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(month);
  const query = useQuery({
    queryKey: ['supervision-objectives', month],
    enabled: valid,
    queryFn: () => api.request<Row[]>(`/dashboard/supervision-objectives?month=${month}`),
  });
  return (
    <Card className="space-y-3 p-4">
      <h2 className="text-lg font-semibold">Objectifs de sorties des superviseurs</h2>
      <p>
        Une sortie correspond à une journée locale distincte de début de visite avec au moins un
        rapport soumis de supervision Épargne mobile, par superviseur et dans vos agences.
      </p>
      <p className="rounded-md bg-cecaw-yellow-50 px-3 py-2 text-sm" role="note">
        Repères de démonstration provisoires, non homologués par CECAW :{' '}
        {DEMO_SUPERVISION_OBJECTIVE_REFERENCES.monthly} sorties par mois et{' '}
        {DEMO_SUPERVISION_OBJECTIVE_REFERENCES.annual} par année. Le décompte des sorties du mardi
        ou du jeudi est également indicatif.
      </p>
      <label>
        Mois de supervision
        <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </label>
      {!valid ? (
        <p>Choisissez un mois valide.</p>
      ) : query.isError ? (
        <p role="alert">Impossible de charger les objectifs.</p>
      ) : query.isPending ? (
        <p>Chargement…</p>
      ) : query.data.length === 0 ? (
        <p>Aucun superviseur dans ce périmètre.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                {[
                  'Superviseur',
                  `Sorties du mois / repère ${DEMO_SUPERVISION_OBJECTIVE_REFERENCES.monthly}`,
                  'Sorties un mardi ou jeudi (indicatif)',
                  `Sorties de l’année / repère ${DEMO_SUPERVISION_OBJECTIVE_REFERENCES.annual}`,
                ].map((h) => (
                  <th className="p-2" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {query.data.map((r) => (
                <tr key={r.id} className="border-t">
                  <th scope="row" className="p-2">
                    {r.name}
                  </th>
                  <td>
                    {r.monthly} / {DEMO_SUPERVISION_OBJECTIVE_REFERENCES.monthly}
                  </td>
                  <td>{r.scheduledDays}</td>
                  <td>
                    {r.annual} / {DEMO_SUPERVISION_OBJECTIVE_REFERENCES.annual}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
