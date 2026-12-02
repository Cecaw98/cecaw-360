'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { agencyCreateSchema, type AgencyCreateInput } from '@cecaw/shared';
import { api } from '@/lib/api';
import { useSession } from '@/features/auth/use-session';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/form-controls';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Loading, PageHeader, ErrorState } from '@/components/ui/states';
export default function AgenciesAdmin() {
  const { data } = useSession();
  const allowed = data?.user.permissions.includes('agency:manage:GLOBAL') ?? false;
  const qc = useQueryClient();
  const regions = useQuery({
    queryKey: ['admin-regions'],
    enabled: allowed,
    queryFn: () =>
      api.request<{ items: { id: string; code: string; name: string }[] }>('/admin/regions'),
  });
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ key: string; body: AgencyCreateInput } | null>(null);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ code: string; name: string } | null>(null);
  if (!allowed)
    return (
      <Alert tone="danger">La création d’une agence exige l’habilitation globale dédiée.</Alert>
    );
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader
        title="Agences"
        description="Créer une agence et la rattacher à une région existante. L’accès des autres utilisateurs reste à attribuer explicitement."
      />
      {created ? (
        <Card className="flex flex-col gap-3 p-4">
          <p role="status">
            Agence créée : {created.code} — {created.name}
          </p>
          <p className="text-sm">
            L’agence a été ajoutée à votre périmètre. Vous pouvez maintenant y rattacher des agents
            et attribuer les accès nécessaires.
          </p>
          <Button
            onClick={() => {
              setCreated(null);
              setPending(null);
            }}
          >
            Créer une autre agence
          </Button>
        </Card>
      ) : regions.isPending ? (
        <Loading />
      ) : regions.isError ? (
        <ErrorState error={regions.error} />
      ) : (
        <Card className="p-4">
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              setError('');
              const f = new FormData(e.currentTarget);
              const parsed = agencyCreateSchema.safeParse({
                code: String(f.get('code')).toUpperCase(),
                name: f.get('name'),
                regionId: f.get('regionId'),
                city: String(f.get('city') || '') || undefined,
                address: String(f.get('address') || '') || undefined,
                reason: f.get('reason'),
              });
              if (!pending && !parsed.success) {
                setError(parsed.error.issues[0]?.message ?? 'Saisie invalide');
                return;
              }
              const intent = pending ?? { key: crypto.randomUUID(), body: parsed.data! };
              setPending(intent);
              setBusy(true);
              try {
                const result = await api.request<{ code: string; name: string }>(
                  '/admin/agencies',
                  { method: 'POST', body: intent.body, idempotencyKey: intent.key },
                );
                setCreated(result);
                await Promise.all([
                  qc.invalidateQueries({ queryKey: ['agencies'] }),
                  qc.invalidateQueries({ queryKey: ['session'] }),
                ]);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Création impossible');
              } finally {
                setBusy(false);
              }
            }}
          >
            <fieldset disabled={busy || pending !== null} className="grid gap-3 sm:grid-cols-2">
              <label>
                Code agence
                <Input
                  name="code"
                  required
                  minLength={2}
                  maxLength={30}
                  placeholder="AG-07"
                  onChange={(e) => {
                    e.target.value = e.target.value.toUpperCase();
                  }}
                />
              </label>
              <label>
                Nom de l’agence
                <Input name="name" required minLength={3} maxLength={150} />
              </label>
              <label>
                Région
                <Select aria-label="Région" name="regionId" required defaultValue="">
                  <option value="">Choisir une région</option>
                  {regions.data.items.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code} — {r.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                Ville
                <Input name="city" maxLength={120} />
              </label>
              <label className="sm:col-span-2">
                Adresse
                <Input name="address" maxLength={300} />
              </label>
              <label className="sm:col-span-2">
                Motif de création
                <Input name="reason" required minLength={5} maxLength={1000} />
              </label>
            </fieldset>
            {error && <Alert tone="danger">{error}</Alert>}
            {pending && error && (
              <p className="text-xs">
                La saisie est conservée pour réessayer la même création sans doublon.
              </p>
            )}
            <Button disabled={busy}>
              {busy ? 'Création…' : pending ? 'Réessayer la création' : 'Créer l’agence'}
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
