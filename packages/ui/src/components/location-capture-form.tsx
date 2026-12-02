import { clientPlaceSchema, type ClientPlaceInput, type GpsCaptureInput } from '@cecaw/shared';
import { useState } from 'react';
import type { LocationTarget } from './client-loans';
const field = 'min-h-11 w-full rounded-md border border-cecaw-gray-300 bg-white px-3 text-sm';
type Row = {
  id: number;
  target: string;
  type: ClientPlaceInput['locationType'];
  address: string;
  neighborhood: string;
  city: string;
  gps?: GpsCaptureInput;
};
const key = (t: LocationTarget) => `${t.ownerType}:${t.ownerId}`;
export async function captureBrowserLocation(): Promise<GpsCaptureInput | undefined> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(undefined);
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracyMeters: p.coords.accuracy,
          capturedAtDevice: new Date(p.timestamp || Date.now()).toISOString(),
        }),
      () => resolve(undefined),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}
export function LocationCaptureForm({
  targets,
  initial,
  onCapture = captureBrowserLocation,
  onSave,
  onCancel,
}: {
  targets: LocationTarget[];
  initial: LocationTarget;
  onCapture?: () => Promise<GpsCaptureInput | undefined>;
  onSave: (rows: ClientPlaceInput[]) => Promise<void>;
  onCancel: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([
    {
      id: 0,
      target: key(initial),
      type:
        initial.ownerType === 'GUARANTEE'
          ? 'GUARANTEE'
          : initial.ownerType === 'GUARANTOR'
            ? 'GUARANTOR_HOME'
            : 'HOME',
      address: '',
      neighborhood: '',
      city: '',
    },
  ]);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState<ClientPlaceInput[] | null>(null);
  const [capturing, setCapturing] = useState<number | null>(null);
  const [error, setError] = useState('');
  const update = (id: number, patch: Partial<Row>) =>
    setRows((old) => old.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <form
      className="flex flex-col gap-4 rounded-xl border border-cecaw-gray-300 bg-white p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || capturing !== null) return;
        setError('');
        const values: ClientPlaceInput[] = [];
        for (const row of rows) {
          const target = targets.find((t) => key(t) === row.target);
          const parsed = clientPlaceSchema.safeParse({
            ownerType: target?.ownerType,
            ownerId: target?.ownerId,
            locationType: row.type,
            addressText: row.address,
            neighborhood: row.neighborhood || undefined,
            city: row.city || undefined,
            gps: row.gps,
          });
          if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? 'Lieu invalide.');
            return;
          }
          values.push(parsed.data);
        }
        setBusy(true);
        try {
          setSubmitted(submitted ?? values);
          await onSave(submitted ?? values);
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Enregistrement impossible.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="font-semibold text-cecaw-blue-900">Ajouter des localisations</h2>
      <p className="text-xs text-cecaw-gray-700">
        Chaque lieu possède sa propre position. Capturez le GPS uniquement lorsque vous êtes sur le
        lieu concerné. Les données bancaires d’origine restent en lecture seule.
      </p>
      {rows.map((row) => {
        const target = targets.find((t) => key(t) === row.target);
        const types =
          target?.ownerType === 'GUARANTEE'
            ? [
                ['GUARANTEE', 'Emplacement du bien'],
                ['OTHER', 'Autre lieu'],
              ]
            : target?.ownerType === 'GUARANTOR'
              ? [
                  ['GUARANTOR_HOME', 'Domicile de la caution'],
                  ['BUSINESS', 'Activité de la caution'],
                  ['OTHER', 'Autre lieu'],
                ]
              : [
                  ['HOME', 'Domicile du client'],
                  ['BUSINESS', 'Activité du client'],
                  ['OTHER', 'Autre lieu'],
                ];
        return (
          <fieldset
            key={row.id}
            disabled={busy || submitted !== null}
            className="flex flex-col gap-2 rounded-lg border p-3"
          >
            <legend className="px-1 text-sm font-semibold">Lieu {rows.indexOf(row) + 1}</legend>
            <label className="text-sm">
              Élément à localiser
              <select
                className={field}
                value={row.target}
                onChange={(e) => {
                  const t = targets.find((t) => key(t) === e.target.value)!;
                  update(row.id, {
                    target: e.target.value,
                    type:
                      t.ownerType === 'GUARANTEE'
                        ? 'GUARANTEE'
                        : t.ownerType === 'GUARANTOR'
                          ? 'GUARANTOR_HOME'
                          : 'HOME',
                    gps: undefined,
                  });
                }}
              >
                {targets.map((t) => (
                  <option key={key(t)} value={key(t)}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Type de lieu
              <select
                className={field}
                value={row.type}
                onChange={(e) =>
                  update(row.id, { type: e.target.value as Row['type'], gps: undefined })
                }
              >
                {types.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Adresse ou repère
              <input
                required
                minLength={3}
                maxLength={300}
                className={field}
                value={row.address}
                onChange={(e) => update(row.id, { address: e.target.value })}
              />
            </label>
            <label className="text-sm">
              Quartier
              <input
                className={field}
                maxLength={120}
                value={row.neighborhood}
                onChange={(e) => update(row.id, { neighborhood: e.target.value })}
              />
            </label>
            <label className="text-sm">
              Ville
              <input
                className={field}
                maxLength={120}
                value={row.city}
                onChange={(e) => update(row.id, { city: e.target.value })}
              />
            </label>
            <button
              type="button"
              disabled={capturing !== null}
              className="min-h-11 rounded-md border font-semibold text-cecaw-blue-900"
              onClick={async () => {
                setCapturing(row.id);
                try {
                  const gps = await onCapture();
                  update(row.id, { gps });
                  if (!gps)
                    setError(
                      'Position indisponible : le lieu peut être enregistré sur déclaration.',
                    );
                } catch {
                  setError('Position indisponible : vérifiez les autorisations de localisation.');
                } finally {
                  setCapturing(null);
                }
              }}
            >
              {' '}
              {capturing === row.id ? 'Localisation…' : 'Enregistrer la position de ce lieu'}
            </button>
            {row.gps && (
              <p role="status" className="text-xs">
                Position captée · précision {Math.round(row.gps.accuracyMeters)} m
              </p>
            )}
            {rows.length > 1 && (
              <button
                type="button"
                className="min-h-11 text-sm underline"
                onClick={() => setRows((old) => old.filter((r) => r.id !== row.id))}
              >
                Retirer ce lieu de la saisie
              </button>
            )}
          </fieldset>
        );
      })}
      <button
        type="button"
        disabled={busy || submitted !== null || rows.length >= 20}
        className="min-h-11 rounded-md border font-semibold text-cecaw-blue-900"
        onClick={() =>
          setRows((old) => [
            ...old,
            {
              id: Math.max(...old.map((r) => r.id)) + 1,
              target: key(initial),
              type:
                initial.ownerType === 'GUARANTEE'
                  ? 'GUARANTEE'
                  : initial.ownerType === 'GUARANTOR'
                    ? 'BUSINESS'
                    : 'BUSINESS',
              address: '',
              neighborhood: '',
              city: '',
            },
          ])
        }
      >
        Ajouter un autre lieu
      </button>
      {error && (
        <p role="alert" className="text-sm text-status-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy || capturing !== null}
          className="min-h-11 rounded-md bg-cecaw-blue-900 px-4 font-semibold text-white"
        >
          {busy
            ? 'Enregistrement…'
            : submitted
              ? 'Réessayer l’enregistrement'
              : 'Enregistrer les localisations'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="min-h-11 rounded-md border px-4"
        >
          Fermer
        </button>
      </div>
    </form>
  );
}
