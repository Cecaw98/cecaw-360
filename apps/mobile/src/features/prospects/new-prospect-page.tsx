import { grantedScope, type ProspectLocationInput } from '@cecaw/shared';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '@/features/auth/use-session';
import { createProspectOffline } from '@/offline/execution';
import { type CaptureResult, browserDevice } from '@/services/device';
const input =
  'border-cecaw-gray-300 focus:border-cecaw-blue-700 h-12 w-full rounded-md border bg-white px-3 outline-none';
type Place = {
  enabled: boolean;
  addressText: string;
  neighborhood: string;
  city: string;
  capture: CaptureResult | null;
};
const blankPlace = (enabled: boolean): Place => ({
  enabled,
  addressText: '',
  neighborhood: '',
  city: '',
  capture: null,
});
function PlaceFields({
  type,
  value,
  onChange,
}: {
  type: 'BUSINESS' | 'HOME';
  value: Place;
  onChange: Dispatch<SetStateAction<Place>>;
}) {
  const [locating, setLocating] = useState(false);
  const label = type === 'BUSINESS' ? 'Lieu d’activité' : 'Domicile';
  return (
    <fieldset className="border-cecaw-gray-300 flex flex-col gap-3 rounded-lg border bg-white p-3">
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
        />
        Renseigner {type === 'BUSINESS' ? 'le lieu d’activité' : 'le domicile'}
      </label>
      {value.enabled && (
        <>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Adresse ou repère *
            <input
              className={input}
              value={value.addressText}
              onChange={(e) => onChange({ ...value, addressText: e.target.value })}
              minLength={3}
              maxLength={300}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Quartier
            <input
              className={input}
              value={value.neighborhood}
              onChange={(e) => onChange({ ...value, neighborhood: e.target.value })}
              maxLength={120}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Ville
            <input
              className={input}
              value={value.city}
              onChange={(e) => onChange({ ...value, city: e.target.value })}
              maxLength={120}
            />
          </label>
          <button
            type="button"
            disabled={locating}
            className="border-cecaw-blue-900 text-cecaw-blue-900 h-11 rounded-md border font-semibold disabled:opacity-60"
            onClick={async () => {
              setLocating(true);
              try {
                const capture = await browserDevice.capturePositionOnce();
                onChange((previous) => ({ ...previous, capture }));
              } finally {
                setLocating(false);
              }
            }}
          >
            {locating ? 'Localisation en cours…' : 'Enregistrer ma position actuelle'}
          </button>
          {value.capture && (
            <p role="status" className="text-xs">
              {'gps' in value.capture
                ? `Position captée (précision ${Math.round(value.capture.gps.accuracyMeters)} m). Le lieu sera « visité », pas encore « vérifié ».`
                : 'Position indisponible : le lieu sera enregistré sur déclaration.'}
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}
export function NewProspectPage() {
  const navigate = useNavigate();
  const { data: session } = useSession();
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    businessName: '',
    phone: '',
    activity: '',
    interest: '',
  });
  const [business, setBusiness] = useState<Place>(blankPlace(true));
  const [home, setHome] = useState<Place>(blankPlace(false));
  const [selectedAgency, setAgency] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const scope = grantedScope(session?.user.permissions ?? [], 'prospect', 'create');
  const agencies =
    scope === 'OWN'
      ? session?.user.agency
        ? [session.user.agency]
        : []
      : (session?.user.agencyScope ?? []);
  const agencyId = selectedAgency || (agencies.length === 1 ? agencies[0]!.id : '');
  if (!scope)
    return (
      <p role="alert" className="text-status-danger text-sm">
        Ce compte ne peut pas créer de prospect. Connectez-vous avec un profil agent terrain
        habilité.
      </p>
    );
  const opt = (v: string) => v.trim() || undefined;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setError(null);
    if (!form.firstName.trim() || !form.lastName.trim())
      return setError('Le nom et le prénom sont obligatoires.');
    if (!agencyId)
      return setError(
        agencies.length
          ? 'Sélectionnez une agence.'
          : 'Aucune agence de rattachement autorisée. Contactez votre administrateur.',
      );
    const locations: ProspectLocationInput[] = [];
    for (const [type, place] of [
      ['BUSINESS', business],
      ['HOME', home],
    ] as const) {
      if (!place.enabled) continue;
      if (place.addressText.trim().length < 3)
        return setError(
          `Indiquez une adresse ou un repère pour ${type === 'HOME' ? 'le domicile' : 'le lieu d’activité'} (3 caractères minimum).`,
        );
      locations.push({
        locationType: type,
        addressText: place.addressText.trim(),
        neighborhood: opt(place.neighborhood),
        city: opt(place.city),
        ...(place.capture && 'gps' in place.capture ? { gps: place.capture.gps } : {}),
      });
    }
    if (!locations.length)
      return setError('Renseignez au moins le lieu d’activité ou le domicile.');
    setSaving(true);
    try {
      await createProspectOffline({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        businessName: opt(form.businessName),
        phone: opt(form.phone),
        activity: opt(form.activity),
        interest: opt(form.interest),
        agencyId,
        locations,
      });
      navigate('/sync', { replace: true });
    } catch {
      setError(
        'Enregistrement local impossible. Votre saisie est conservée dans le formulaire ; réessayez.',
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <h1 className="text-cecaw-blue-900 text-xl font-bold">Nouveau prospect</h1>
      <p className="text-sm">
        Vous pouvez enregistrer le lieu d’activité et le domicile ensemble. Capturez la position de
        chaque lieu uniquement lorsque vous vous y trouvez.
      </p>
      <fieldset disabled={saving} className="flex flex-col gap-3">
        {(
          [
            ['lastName', 'Nom *'],
            ['firstName', 'Prénom *'],
            ['businessName', 'Nom commercial'],
            ['phone', 'Téléphone'],
            ['activity', 'Activité'],
            ['interest', 'Besoin exprimé'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="flex flex-col gap-1 text-sm font-medium">
            {label}
            <input
              className={input}
              type={k === 'phone' ? 'tel' : 'text'}
              maxLength={k === 'firstName' || k === 'lastName' ? 80 : k === 'phone' ? 30 : 120}
              value={form[k]}
              onChange={(e) => setForm({ ...form, [k]: e.target.value })}
            />
          </label>
        ))}
        {agencies.length > 1 && (
          <label className="flex flex-col gap-1 text-sm font-medium">
            Agence
            <select
              className={input}
              value={selectedAgency}
              onChange={(e) => setAgency(e.target.value)}
            >
              <option value="">Choisir une agence</option>
              {agencies.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <PlaceFields type="BUSINESS" value={business} onChange={setBusiness} />
        <PlaceFields type="HOME" value={home} onChange={setHome} />
      </fieldset>
      {error && (
        <p role="alert" className="text-status-danger text-sm">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={saving || !agencies.length}
        className="bg-cecaw-blue-900 h-12 rounded-md font-semibold text-white disabled:opacity-60"
      >
        {saving ? 'Enregistrement…' : 'Enregistrer le prospect'}
      </button>
      {!agencies.length && (
        <p role="alert" className="text-status-danger text-sm">
          Aucune agence de rattachement autorisée. Contactez votre administrateur.
        </p>
      )}
      <p className="text-cecaw-gray-500 text-xs">
        Transmission automatique dès que le réseau le permet. Aucun clic de synchronisation n’est
        nécessaire ; l’envoi est confirmé uniquement après réception par le serveur.
      </p>
    </form>
  );
}
