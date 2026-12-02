import {
  type GpsCaptureInput,
  type GuaranteeCreate,
  type GuarantorCreate,
  guaranteeCreateSchema,
  guarantorCreateSchema,
} from '@cecaw/shared';
import { useEffect, useRef, useState } from 'react';
import { captureBrowserLocation } from './location-capture-form';

const field = 'min-h-11 w-full rounded-md border border-cecaw-gray-300 bg-white px-3 text-sm';
const label = 'flex flex-col gap-1 text-sm';

export type GuaranteeFormKind = 'GUARANTEE' | 'GUARANTOR';
export type GuaranteeFormPayload =
  { kind: 'GUARANTEE'; body: GuaranteeCreate } | { kind: 'GUARANTOR'; body: GuarantorCreate };

/**
 * Déclaration d'une garantie ou d'une caution sur un crédit (D-041). Validée avec les schémas
 * partagés de l'API. Le relevé GPS est ponctuel, à la demande, et proposé seulement quand
 * l'écran le permet (sur le terrain) : depuis un bureau, il ferait croire à un relevé sur place.
 */
export function GuaranteeForm({
  kind,
  loanLabel,
  allowGps,
  onCapture = captureBrowserLocation,
  onSave,
  onCancel,
}: {
  kind: GuaranteeFormKind;
  loanLabel: string;
  allowGps: boolean;
  onCapture?: () => Promise<GpsCaptureInput | undefined>;
  onSave: (payload: GuaranteeFormPayload) => Promise<void>;
  onCancel: () => void;
}) {
  const [type, setType] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [description, setDescription] = useState('');
  const [addressText, setAddressText] = useState('');
  const [ownedByBorrower, setOwned] = useState(true);
  const [withPlace, setWithPlace] = useState(false);
  const [placeType, setPlaceType] = useState(kind === 'GUARANTEE' ? 'GUARANTEE' : 'GUARANTOR_HOME');
  const [placeAddress, setPlaceAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [city, setCity] = useState('');
  const [gps, setGps] = useState<GpsCaptureInput | undefined>();
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  // Le formulaire s'ouvre au-dessus de la liste : l'amener à la vue et sur le premier champ.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    ref.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
  }, []);

  const opt = (v: string) => (v.trim() ? v.trim() : undefined);
  const place = withPlace
    ? [
        {
          locationType: placeType,
          addressText: placeAddress.trim(),
          neighborhood: opt(neighborhood),
          city: opt(city),
          gps,
        },
      ]
    : [];

  async function submit() {
    const recordedAtDevice = new Date().toISOString();
    const parsed =
      kind === 'GUARANTEE'
        ? guaranteeCreateSchema.safeParse({
            recordedAtDevice,
            guaranteeType: type,
            description: opt(description),
            addressText: opt(addressText),
            ownedByBorrower,
            locations: place,
          })
        : guarantorCreateSchema.safeParse({
            recordedAtDevice,
            name,
            phone: opt(phone),
            description: opt(description),
            locations: place,
          });
    if (!parsed.success) {
      setErrors(
        parsed.error.issues.map((i) =>
          i.path.includes('addressText') && i.path.includes('locations')
            ? 'Adresse du lieu : 3 caractères au moins.'
            : i.message,
        ),
      );
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      await onSave(
        kind === 'GUARANTEE'
          ? { kind, body: parsed.data as GuaranteeCreate }
          : { kind, body: parsed.data as GuarantorCreate },
      );
    } catch (e) {
      setErrors([e instanceof Error ? e.message : 'Enregistrement impossible.']);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      ref={ref}
      className="flex flex-col gap-3 rounded-xl border border-cecaw-gray-300 bg-white p-4"
      aria-label={kind === 'GUARANTEE' ? 'Nouvelle garantie' : 'Nouvelle caution'}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h3 className="font-semibold text-cecaw-blue-900">
        {kind === 'GUARANTEE' ? 'Nouvelle garantie' : 'Nouvelle caution'} · {loanLabel}
      </h3>
      <p className="rounded bg-cecaw-yellow-50 px-2 py-1 text-xs text-status-warning">
        Déclaration terrain CECAW 360 : elle n’est pas enregistrée dans le système bancaire et reste
        « non rapprochée » jusqu’à vérification.
      </p>
      {kind === 'GUARANTEE' ? (
        <>
          <label className={label}>
            Type de garantie
            <input
              className={field}
              value={type}
              maxLength={50}
              placeholder="Libellé utilisé par l’agence"
              onChange={(e) => setType(e.target.value)}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={ownedByBorrower}
              onChange={(e) => setOwned(e.target.checked)}
            />
            Le bien appartient au titulaire du crédit
          </label>
          <label className={label}>
            Adresse du bien (facultatif)
            <input
              className={field}
              value={addressText}
              maxLength={300}
              onChange={(e) => setAddressText(e.target.value)}
            />
          </label>
        </>
      ) : (
        <>
          <label className={label}>
            Nom de la caution
            <input
              className={field}
              value={name}
              maxLength={200}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className={label}>
            Téléphone (facultatif)
            <input
              className={field}
              type="tel"
              value={phone}
              maxLength={30}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
        </>
      )}
      <label className={label}>
        {kind === 'GUARANTEE'
          ? 'Description du bien (facultatif)'
          : 'Lien avec l’emprunteur ou précision (facultatif)'}
        <textarea
          className={`${field} min-h-20 py-2`}
          value={description}
          maxLength={500}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4"
          checked={withPlace}
          onChange={(e) => setWithPlace(e.target.checked)}
        />
        {kind === 'GUARANTEE'
          ? 'Enregistrer l’emplacement du bien'
          : 'Enregistrer un lieu de la caution'}
      </label>
      {withPlace && (
        <fieldset className="flex flex-col gap-3 rounded-lg border border-cecaw-gray-300 p-3">
          <legend className="px-1 text-sm font-medium">Lieu</legend>
          {kind === 'GUARANTOR' && (
            <label className={label}>
              Type de lieu
              <select
                className={field}
                value={placeType}
                onChange={(e) => setPlaceType(e.target.value)}
              >
                <option value="GUARANTOR_HOME">Domicile de la caution</option>
                <option value="BUSINESS">Activité de la caution</option>
                <option value="OTHER">Autre lieu</option>
              </select>
            </label>
          )}
          <label className={label}>
            Adresse du lieu
            <input
              className={field}
              value={placeAddress}
              maxLength={300}
              onChange={(e) => setPlaceAddress(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>
              Quartier
              <input
                className={field}
                value={neighborhood}
                maxLength={120}
                onChange={(e) => setNeighborhood(e.target.value)}
              />
            </label>
            <label className={label}>
              Ville
              <input
                className={field}
                value={city}
                maxLength={120}
                onChange={(e) => setCity(e.target.value)}
              />
            </label>
          </div>
          {allowGps ? (
            <div className="flex flex-col gap-1 text-sm">
              <button
                type="button"
                className="min-h-11 rounded-md border border-cecaw-blue-900 px-3 font-semibold text-cecaw-blue-900"
                onClick={async () => {
                  setGpsMessage('Relevé de la position en cours…');
                  const p = await onCapture();
                  setGps(p);
                  setGpsMessage(
                    p
                      ? `Position relevée (précision ${Math.round(p.accuracyMeters)} m).`
                      : 'Position indisponible : le lieu sera enregistré sans GPS.',
                  );
                }}
              >
                Relever ma position actuelle (sur place)
              </button>
              {gpsMessage && (
                <span role="status" className="text-xs text-cecaw-gray-700">
                  {gpsMessage}
                </span>
              )}
            </div>
          ) : (
            <p className="text-xs text-cecaw-gray-700">
              Saisie au bureau : le lieu est enregistré sans GPS ; la position sera relevée lors
              d’une visite sur place.
            </p>
          )}
        </fieldset>
      )}
      {errors.length > 0 && (
        <ul role="alert" className="list-disc pl-5 text-sm text-status-danger">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          className="min-h-11 rounded-md bg-cecaw-blue-900 px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded-md border border-cecaw-gray-300 px-4 text-sm"
        >
          Annuler
        </button>
      </div>
    </form>
  );
}
