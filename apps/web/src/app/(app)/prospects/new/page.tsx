'use client';
import { useState, type Dispatch, type SetStateAction } from 'react';
import Link from 'next/link';
import {
  prospectCreateSchema,
  grantedScope,
  type ProspectCreateInput,
  type GpsCaptureInput,
} from '@cecaw/shared';
import { captureBrowserLocation } from '@cecaw/ui';
import { useSession } from '@/features/auth/use-session';
import { api } from '@/lib/api';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/form-controls';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/states';
type Place = {
  enabled: boolean;
  address: string;
  neighborhood: string;
  city: string;
  gps?: GpsCaptureInput;
};
const empty = (enabled: boolean): Place => ({ enabled, address: '', neighborhood: '', city: '' });
export default function NewProspectPage() {
  const { data } = useSession();
  const user = data?.user;
  const scope = grantedScope(user?.permissions ?? [], 'prospect', 'create');
  const agencies = (user?.agencyScope ?? []).filter(
    (a) => scope === 'AGENCY' || a.id === user?.agency?.id,
  );
  const [home, setHome] = useState(empty(false));
  const [business, setBusiness] = useState(empty(true));
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<{ key: string; body: ProspectCreateInput } | null>(null);
  const [created, setCreated] = useState<{ id: string; reference: string } | null>(null);
  if (!scope) return <Alert tone="danger">Votre profil ne permet pas de créer un prospect.</Alert>;
  const place = (
    title: string,
    kind: 'HOME' | 'BUSINESS',
    value: Place,
    update: Dispatch<SetStateAction<Place>>,
  ) => (
    <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
      <legend className="px-1 font-semibold">{title}</legend>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => update({ ...value, enabled: e.target.checked })}
        />
        Renseigner ce lieu
      </label>
      {value.enabled && (
        <>
          <label>
            Adresse ou repère
            <Input
              required
              minLength={3}
              maxLength={300}
              value={value.address}
              onChange={(e) => update({ ...value, address: e.target.value })}
            />
          </label>
          <label>
            Quartier
            <Input
              value={value.neighborhood}
              maxLength={120}
              onChange={(e) => update({ ...value, neighborhood: e.target.value })}
            />
          </label>
          <label>
            Ville
            <Input
              value={value.city}
              maxLength={120}
              onChange={(e) => update({ ...value, city: e.target.value })}
            />
          </label>
          <Button
            type="button"
            variant="secondary"
            disabled={locating !== null}
            onClick={async () => {
              setLocating(kind);
              try {
                const gps = await captureBrowserLocation();
                if (gps) {
                  update((current) => ({ ...current, gps }));
                  setError('');
                } else
                  setError('Position indisponible. Vous pouvez enregistrer l’adresse sans GPS.');
              } finally {
                setLocating(null);
              }
            }}
          >
            {locating === kind ? 'Localisation…' : 'Enregistrer la position de ce lieu'}
          </Button>
          {value.gps && (
            <p role="status" className="text-xs">
              Position captée · précision {Math.round(value.gps.accuracyMeters)} m
            </p>
          )}
        </>
      )}
    </fieldset>
  );
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link href="/prospects" className="text-sm underline">
        ← Prospects
      </Link>
      <PageHeader
        title="Nouveau prospect"
        description="Saisie web, avec ou sans GPS. Chaque lieu conserve sa propre adresse et sa capture ponctuelle."
      />
      {created ? (
        <Card className="flex flex-col gap-3 p-4">
          <p role="status">Prospect enregistré : {created.reference}</p>
          <Link className="underline" href={`/prospects/${created.id}`}>
            Ouvrir la fiche du prospect
          </Link>
        </Card>
      ) : !agencies.length ? (
        <Alert tone="warning">Aucune agence autorisée pour la création.</Alert>
      ) : (
        <Card className="p-4">
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || locating) return;
              setError('');
              const f = new FormData(e.currentTarget);
              const locations = [
                { kind: 'BUSINESS' as const, value: business },
                { kind: 'HOME' as const, value: home },
              ]
                .filter((p) => p.value.enabled)
                .map((p) => ({
                  locationType: p.kind,
                  addressText: p.value.address,
                  neighborhood: p.value.neighborhood || undefined,
                  city: p.value.city || undefined,
                  gps: p.value.gps,
                }));
              const parsed = prospectCreateSchema.safeParse({
                firstName: f.get('firstName'),
                lastName: f.get('lastName'),
                businessName: String(f.get('businessName') || '') || undefined,
                phone: String(f.get('phone') || '') || undefined,
                activity: String(f.get('activity') || '') || undefined,
                interest: String(f.get('interest') || '') || undefined,
                agencyId: f.get('agencyId'),
                recordedAtDevice: new Date().toISOString(),
                locations: locations.length ? locations : undefined,
              });
              if (!pending && !parsed.success) {
                setError(parsed.error.issues[0]?.message ?? 'Saisie invalide');
                return;
              }
              const intent = pending ?? { key: crypto.randomUUID(), body: parsed.data! };
              setPending(intent);
              setBusy(true);
              try {
                const result = await api.request<{ id: string; reference: string }>('/prospects', {
                  method: 'POST',
                  body: intent.body,
                  idempotencyKey: intent.key,
                });
                setCreated(result);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Enregistrement impossible');
              } finally {
                setBusy(false);
              }
            }}
          >
            <fieldset disabled={busy || pending !== null} className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label>
                  Prénom
                  <Input name="firstName" required maxLength={80} />
                </label>
                <label>
                  Nom
                  <Input name="lastName" required maxLength={80} />
                </label>
                <label>
                  Nom commercial
                  <Input name="businessName" maxLength={120} />
                </label>
                <label>
                  Téléphone
                  <Input name="phone" maxLength={30} />
                </label>
                <label>
                  Activité
                  <Input name="activity" maxLength={120} />
                </label>
                <label>
                  Besoin exprimé
                  <Input name="interest" maxLength={120} />
                </label>
                <label className="sm:col-span-2">
                  Agence
                  <Select
                    aria-label="Agence"
                    name="agencyId"
                    defaultValue={agencies.length === 1 ? agencies[0]!.id : ''}
                    required
                  >
                    <option value="">Choisir une agence</option>
                    {agencies.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                {place('Lieu d’activité', 'BUSINESS', business, setBusiness)}
                {place('Domicile', 'HOME', home, setHome)}
              </div>
            </fieldset>
            {error && <Alert tone="danger">{error}</Alert>}
            <Button disabled={busy || locating !== null}>
              {busy
                ? 'Enregistrement…'
                : pending
                  ? 'Réessayer l’enregistrement'
                  : 'Enregistrer le prospect'}
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
