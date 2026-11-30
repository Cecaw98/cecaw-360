'use client';

import {
  COHERENCE_LABELS,
  GPS_UNAVAILABLE_LABELS,
  type FormField,
  type GpsUnavailableReason,
  type ReportDetail,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export const COHERENCE_TONE: Record<string, BadgeTone> = {
  ON_SITE_COHERENT: 'success',
  OFF_SITE_REVIEW: 'warning',
  LATE_REPORT: 'warning',
  GPS_UNAVAILABLE: 'neutral',
  GPS_INACCURATE: 'neutral',
  REFERENCE_UNVERIFIED: 'info',
  REQUIRES_REVIEW: 'danger',
};

export function displayValue(field: FormField, value: unknown): string {
  if (value === undefined || value === null || value === '') return '—';
  if (field.type === 'boolean') return value === true ? 'Oui' : 'Non';
  if (field.type === 'select')
    return field.options?.find((o) => o.value === value)?.label ?? String(value);
  if (field.type === 'decimal') return `${Number(value).toLocaleString('fr-FR')} FCFA`;
  if (field.type === 'date' && typeof value === 'string')
    return value.split('-').reverse().join('/');
  return String(value);
}

const fmt = (v: string | null) => (v ? formatDateTimeDouala(v) : '—');

/** Photo servie par l'API avec les droits de l'utilisateur (aucune URL publique). */
function EvidenceImage({ id, alt }: { id: string; alt: string }) {
  const img = useQuery({
    queryKey: ['evidence', id],
    staleTime: Infinity,
    queryFn: async () => {
      const res = await fetch(`${API_URL}/api/v1/evidence/${id}`, { credentials: 'include' });
      if (!res.ok) throw new Error('Pièce inaccessible.');
      return URL.createObjectURL(await res.blob());
    },
  });
  if (img.isError) return <p className="text-status-danger text-xs">Pièce inaccessible.</p>;
  if (!img.data) return <div className="bg-cecaw-gray-100 h-28 w-36 animate-pulse rounded" />;
  // eslint-disable-next-line @next/next/no-img-element -- binaire privé servi via URL blob
  return <img src={img.data} alt={alt} className="h-28 w-36 rounded border object-cover" />;
}

export function ReportView({ report }: { report: ReportDetail }) {
  const fields = (report.form.definition as { fields: FormField[] }).fields;
  const sections: { name: string; fields: FormField[] }[] = [];
  for (const f of fields) {
    if (f.showIf && report.payload[f.showIf.field] !== f.showIf.equals) continue;
    const last = sections.at(-1);
    if (last?.name === f.section) last.fields.push(f);
    else sections.push({ name: f.section, fields: [f] });
  }
  const t = report.timestamps;
  const gpsReason = (r: string | null) =>
    r ? (GPS_UNAVAILABLE_LABELS[r as GpsUnavailableReason] ?? r) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Cohérence GPS et temporelle</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {report.coherence ? (
              <>
                <Badge tone={COHERENCE_TONE[report.coherence.status]}>
                  {COHERENCE_LABELS[report.coherence.status]}
                </Badge>
                <p>{report.coherence.explanation}</p>
                <p className="text-cecaw-gray-500 text-xs">
                  Statut d’examen, jamais un constat de fraude. Seuils provisoires non homologués.
                </p>
              </>
            ) : (
              <p className="text-cecaw-gray-700">Évaluée à la soumission du rapport.</p>
            )}
            {report.visit && (
              <ul className="text-cecaw-gray-700 text-xs">
                <li>
                  Arrivée :{' '}
                  {report.visit.checkIn
                    ? `${report.visit.checkIn.latitude.toFixed(5)}, ${report.visit.checkIn.longitude.toFixed(5)} (± ${Math.round(report.visit.checkIn.accuracyMeters)} m)`
                    : `sans position — ${gpsReason(report.visit.checkInGpsUnavailableReason) ?? 'motif non renseigné'}`}
                </li>
                <li>
                  Départ :{' '}
                  {report.visit.checkOut
                    ? `${report.visit.checkOut.latitude.toFixed(5)}, ${report.visit.checkOut.longitude.toFixed(5)} (± ${Math.round(report.visit.checkOut.accuracyMeters)} m)`
                    : `sans position — ${gpsReason(report.visit.checkOutGpsUnavailableReason) ?? 'motif non renseigné'}`}
                </li>
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Horodatages (heure de Douala)</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-sm">
              <dt className="text-cecaw-gray-700">Début de visite (téléphone)</dt>
              <dd>{fmt(t.visitStartedAtDevice)}</dd>
              <dt className="text-cecaw-gray-700">Fin de visite (téléphone)</dt>
              <dd>{fmt(t.visitEndedAtDevice)}</dd>
              <dt className="text-cecaw-gray-700">Saisie du rapport (téléphone)</dt>
              <dd>{fmt(t.recordedAtDevice)}</dd>
              <dt className="text-cecaw-gray-700">Réception par le serveur</dt>
              <dd>{fmt(t.receivedAtServer)}</dd>
              <dt className="text-cecaw-gray-700">Synchronisation</dt>
              <dd>{fmt(t.syncedAtServer)}</dd>
            </dl>
            {report.offline && (
              <Badge tone="info" className="mt-2">
                Saisi hors connexion
              </Badge>
            )}
            <p className="text-cecaw-gray-500 mt-2 text-xs">
              L’heure du téléphone n’est pas une preuve absolue : les écarts sont signalés.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Intégrité</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {report.status === 'SUBMITTED' ? (
              <>
                <Badge tone={report.hashVerified ? 'success' : 'danger'}>
                  {report.hashVerified
                    ? 'Empreinte vérifiée'
                    : 'Empreinte NON vérifiée — à signaler'}
                </Badge>
                <p className="font-mono text-[11px] break-all">{report.immutableHash}</p>
                <ul className="text-xs">
                  {report.versions.map((v) => (
                    <li key={v.versionNumber}>
                      v{v.versionNumber} — {v.kind === 'INITIAL' ? 'constat initial' : 'addendum'} —{' '}
                      {fmt(v.createdAt)} — {v.createdBy}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>Brouillon : non figé.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            Constat — {report.form.name} (v{report.form.version})
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          {sections.map((s, i) => (
            <section key={`${i}-${s.name}`}>
              <h3 className="text-cecaw-blue-900 mb-1 text-sm font-semibold">{s.name}</h3>
              <dl className="divide-cecaw-gray-100 divide-y text-sm">
                {s.fields.map((f) => (
                  <div key={f.code} className="grid grid-cols-2 gap-2 py-1">
                    <dt className="text-cecaw-gray-700">{f.label}</dt>
                    <dd>{displayValue(f, report.payload[f.code])}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </CardContent>
      </Card>

      {report.addenda.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Addenda (le constat initial reste inchangé)</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            {report.addenda.map((a) => (
              <div key={a.id} className="border-cecaw-yellow border-l-4 pl-3">
                <div className="font-medium">
                  {fmt(a.createdAt)} — {a.author}
                </div>
                <div className="italic">Motif : {a.reason}</div>
                <ul className="text-xs">
                  {Object.entries(a.changes).map(([k, v]) => {
                    const f = fields.find((x) => x.code === k);
                    return (
                      <li key={k}>
                        {f?.label ?? k} : {f ? displayValue(f, v) : String(v)}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {report.evidence.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Photos ({report.evidence.length})</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            {report.evidence.map((e) => (
              <figure key={e.id} className="text-xs">
                <EvidenceImage id={e.id} alt={e.originalFileName} />
                <figcaption className="text-cecaw-gray-700 mt-1">
                  {e.capturedAtDevice ? fmt(e.capturedAtDevice) : '—'} ·{' '}
                  {(e.sizeBytes / 1024).toFixed(0)} ko
                </figcaption>
              </figure>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** Ouvre le PDF (servi avec les droits de l'utilisateur) dans un nouvel onglet. */
export async function openReportPdf(reportId: string) {
  const res = await fetch(`${API_URL}/api/v1/reports/${reportId}/pdf`, { credentials: 'include' });
  if (!res.ok) throw new Error('PDF indisponible.');
  window.open(URL.createObjectURL(await res.blob()), '_blank', 'noopener');
}

export function useReport(id: string) {
  return useQuery({
    queryKey: ['report', id],
    queryFn: () => api.request<ReportDetail>(`/reports/${id}`),
  });
}
