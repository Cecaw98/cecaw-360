'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader, ErrorState, Loading } from '@/components/ui/states';
import { Alert } from '@/components/ui/alert';
import { useSession } from '@/features/auth/use-session';
import { useSettings, useSaveSetting, type Setting } from '@/features/admin/administration-api';
import { can } from '@/lib/permissions';
function SettingForm({ setting, editable }: { setting: Setting; editable: boolean }) {
  const [value, setValue] = useState(String(setting.value));
  const [reason, setReason] = useState('');
  const save = useSaveSetting();
  return (
    <Card className="p-4">
      <p className="mb-2 text-xs text-cecaw-gray-700">
        {setting.category} · Paramètre global · Révision {setting.revision}
      </p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({
            code: setting.code,
            value: Number(value),
            expectedValue: setting.value,
            expectedRevision: setting.revision,
            reason,
          });
        }}
      >
        <label className="text-sm font-semibold" htmlFor={setting.code}>
          {setting.label} ({setting.unit})
        </label>
        <Input
          id={setting.code}
          type="number"
          min={setting.min}
          max={setting.max}
          step={1}
          required
          disabled={!editable || save.isPending}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <p className="text-xs text-cecaw-gray-700">
          Plage autorisée : {setting.min}–{setting.max} {setting.unit}. Valeur par défaut :{' '}
          {setting.defaultValue} {setting.unit}.{' '}
          {setting.provisional ? 'Valeur provisoire, non homologuée par CECAW.' : ''}
        </p>
        {editable && (
          <>
            <label className="text-sm">
              Motif de modification
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                minLength={3}
                maxLength={1000}
                required
              />
            </label>
            <Button disabled={save.isPending || Number(value) === setting.value}>
              {save.isPending ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </>
        )}
        {save.isError && <ErrorState error={save.error} />}
        {save.isSuccess && (
          <p role="status" className="text-sm">
            Configuration enregistrée.
          </p>
        )}
      </form>
    </Card>
  );
}
export default function ConfigurationsPage() {
  const { data } = useSession();
  const p = data?.user.permissions ?? [];
  const read = can(p, 'threshold', 'read');
  const settings = useSettings(read);
  if (!read) return <Alert tone="danger">Vous n’avez pas accès aux configurations métier.</Alert>;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <PageHeader
        title="Configurations métier"
        description="Chaque modification est motivée et journalisée. Les rapports déjà soumis conservent leur constat et leurs empreintes."
      />
      {settings.isPending ? (
        <Loading />
      ) : settings.isError ? (
        <ErrorState error={settings.error} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {settings.data.items.map((s) => (
            <SettingForm
              key={`${s.code}:${s.revision}`}
              setting={s}
              editable={can(p, 'threshold', 'manage')}
            />
          ))}
        </div>
      )}
    </div>
  );
}
