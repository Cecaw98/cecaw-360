// Scénario 1 : l'agent enregistre un prospect et son lieu, avec une position GPS ponctuelle.
// Fonctionne hors connexion : la création est mise en file et confirmée plus tard.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '@/features/auth/use-session';
import { createProspectOffline } from '@/offline/execution';
import { type CaptureResult, browserDevice } from '@/services/device';

const input =
  'border-cecaw-gray-300 focus:border-cecaw-blue-700 h-12 w-full rounded-md border bg-white px-3 outline-none';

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
    addressText: '',
    neighborhood: '',
  });
  const [locationType, setLocationType] = useState<'BUSINESS' | 'HOME'>('BUSINESS');
  const [capture, setCapture] = useState<CaptureResult | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

  const agencyId = session?.user.agency?.id;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.firstName.trim() || !form.lastName.trim())
      return setError('Le nom et le prénom sont obligatoires.');
    if (!agencyId) return setError('Aucune agence de rattachement.');
    if (form.addressText.trim().length < 3)
      return setError('Indiquez une adresse ou un repère (3 caractères minimum).');
    const opt = (v: string) => v.trim() || undefined;
    await createProspectOffline({
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      businessName: opt(form.businessName),
      phone: opt(form.phone),
      activity: opt(form.activity),
      interest: opt(form.interest),
      agencyId,
      location: {
        locationType,
        addressText: form.addressText.trim(),
        neighborhood: opt(form.neighborhood),
        city: undefined,
        ...(capture && 'gps' in capture ? { gps: capture.gps } : {}),
      },
    });
    navigate('/sync', { replace: true });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <h1 className="text-cecaw-blue-900 text-xl font-bold">Nouveau prospect</h1>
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
            value={form[k]}
            onChange={set(k)}
          />
        </label>
      ))}

      <fieldset className="border-cecaw-gray-300 flex flex-col gap-2 rounded-lg border bg-white p-3">
        <legend className="px-1 text-sm font-semibold">Lieu</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['BUSINESS', 'HOME'] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={locationType === t}
              onClick={() => setLocationType(t)}
              className={`h-11 rounded-md border text-sm font-semibold ${locationType === t ? 'border-cecaw-blue-900 bg-cecaw-blue-900 text-white' : 'border-cecaw-gray-300'}`}
            >
              {t === 'BUSINESS' ? 'Lieu d’activité' : 'Domicile'}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Adresse ou repère *
          <input className={input} value={form.addressText} onChange={set('addressText')} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Quartier
          <input className={input} value={form.neighborhood} onChange={set('neighborhood')} />
        </label>
        <button
          type="button"
          disabled={locating}
          className="border-cecaw-blue-900 text-cecaw-blue-900 h-11 rounded-md border font-semibold disabled:opacity-60"
          onClick={async () => {
            setLocating(true);
            setCapture(await browserDevice.capturePositionOnce());
            setLocating(false);
          }}
        >
          {locating ? 'Localisation en cours…' : 'Enregistrer ma position actuelle'}
        </button>
        {capture && (
          <p className="text-xs" role="status">
            {'gps' in capture
              ? `Position captée (précision ${Math.round(capture.gps.accuracyMeters)} m). Le lieu sera « visité », pas encore « vérifié ».`
              : 'Position indisponible : le lieu sera enregistré sur déclaration.'}
          </p>
        )}
      </fieldset>

      {error && (
        <p role="alert" className="text-status-danger text-sm">
          {error}
        </p>
      )}
      <button type="submit" className="bg-cecaw-blue-900 h-12 rounded-md font-semibold text-white">
        Enregistrer le prospect
      </button>
      <p className="text-cecaw-gray-500 text-xs">
        Hors connexion, le prospect est conservé sur le téléphone et transmis au retour du réseau.
      </p>
    </form>
  );
}
