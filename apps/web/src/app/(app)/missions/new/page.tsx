'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  ApiClientError,
  MISSION_PRIORITIES,
  MISSION_TYPES,
  PRIORITY_LABELS,
  type MissionDetail,
  type Paginated,
  doualaLocalToIso,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FieldError, Select, Textarea } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/states';
import { useSession } from '@/features/auth/use-session';
import {
  toQuery,
  useAssignableAgents,
  useDuplicateCheck,
  useMissionTypes,
} from '@/features/missions/api';
import { api } from '@/lib/api';

const formSchema = z
  .object({
    missionTypeId: z.string().min(1, 'Choisissez un type de mission.'),
    agencyId: z.string().min(1, 'Choisissez une agence.'),
    targetId: z.string().min(1, 'Choisissez la cible de la mission.'),
    assignedToId: z.string(),
    date: z.string().min(1, 'Date requise.'),
    start: z.string().min(1, 'Heure de début requise.'),
    end: z.string().min(1, 'Heure de fin requise.'),
    priority: z.enum(MISSION_PRIORITIES),
    title: z.string().trim().min(3, 'Objet requis (3 caractères minimum).').max(160),
    description: z.string().max(2000),
    duplicateJustification: z.string().max(500),
  })
  .refine((v) => v.end > v.start, {
    message: 'La fin doit être postérieure au début.',
    path: ['end'],
  });
type FormValues = z.infer<typeof formSchema>;

interface TargetOption {
  id: string;
  label: string;
  detail: string;
}

function useTargets(kind: 'CLIENT' | 'PROSPECT' | undefined, agencyId: string, q: string) {
  return useQuery({
    queryKey: ['targets', kind, agencyId, q],
    enabled: !!kind && !!agencyId,
    queryFn: async (): Promise<TargetOption[]> => {
      if (kind === 'PROSPECT') {
        const res = await api.request<
          Paginated<{
            id: string;
            reference: string;
            firstName: string;
            lastName: string;
            businessName: string | null;
            activity: string | null;
          }>
        >(`/prospects${toQuery({ agencyId, q, pageSize: 15 })}`);
        return res.items.map((p) => ({
          id: p.id,
          label: p.businessName ?? `${p.lastName} ${p.firstName}`,
          detail: `${p.reference}${p.activity ? ` — ${p.activity}` : ''}`,
        }));
      }
      const res = await api.request<
        Paginated<{ id: string; displayName: string; sourceClientId: string; clientType: string }>
      >(`/clients${toQuery({ agencyId, q, pageSize: 15 })}`);
      return res.items.map((c) => ({
        id: c.id,
        label: c.displayName,
        detail: `${c.sourceClientId} — ${c.clientType}`,
      }));
    },
  });
}

export default function NewMissionPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const types = useMissionTypes();
  // Une clé par formulaire : un double clic ou un rejeu réseau ne crée qu'une mission.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [search, setSearch] = useState('');
  const [selectedTarget, setSelectedTarget] = useState<TargetOption | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const scope = useMemo(() => session?.user.agencyScope ?? [], [session]);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      missionTypeId: '',
      agencyId: session?.user.agency?.id ?? scope[0]?.id ?? '',
      targetId: '',
      assignedToId: '',
      date: '',
      start: '08:00',
      end: '09:00',
      priority: 'NORMAL',
      title: '',
      description: '',
      duplicateJustification: '',
    },
  });
  const { errors, isSubmitting } = form.formState;
  const values = useWatch({ control: form.control }) as FormValues;

  const type = types.data?.find((t) => t.id === values.missionTypeId);
  const targetKind = type
    ? (MISSION_TYPES.find((d) => d.code === type.code)?.targetTypes[0] as 'CLIENT' | 'PROSPECT')
    : undefined;
  const multi = type?.code === 'MOBILE_SAVINGS_SUPERVISION';
  const [collector, setCollector] = useState('');
  const [picked, setPicked] = useState<TargetOption[]>([]);
  const resetPortfolio = () => {
    setCollector('');
    setPicked([]);
    setSelectedTarget(null);
    form.setValue('targetId', '');
    setSearch('');
  };
  const ordinary = useTargets(multi ? undefined : targetKind, values.agencyId, search);
  const collectors = useQuery({
    queryKey: ['collectors', values.agencyId],
    enabled: multi && !!values.agencyId,
    queryFn: () =>
      api.request<TargetOption[]>(
        '/missions/collector-portfolio' + toQuery({ agencyId: values.agencyId }),
      ),
  });
  const portfolio = useQuery({
    queryKey: ['portfolio-select', values.agencyId, collector, search],
    enabled: multi && !!collector,
    queryFn: () =>
      api.request<TargetOption[]>(
        '/missions/collector-portfolio' +
          toQuery({ agencyId: values.agencyId, collectorCode: collector, q: search }),
      ),
  });
  const targets = multi ? portfolio : ordinary;
  const agents = useAssignableAgents(values.agencyId || undefined);
  const startIso =
    values.date && values.start ? doualaLocalToIso(values.date, values.start) : undefined;
  const duplicates = useDuplicateCheck({
    targetType: targetKind,
    targetId: values.targetId || undefined,
    scheduledStartAt: startIso,
  });

  useEffect(() => {
    if (!form.getValues('agencyId') && session)
      form.setValue('agencyId', session.user.agency?.id ?? scope[0]?.id ?? '');
  }, [session, scope, form]);

  // Proposition d'objet : « Type — cible », modifiable.
  useEffect(() => {
    if (type && selectedTarget && !form.getFieldState('title').isDirty) {
      form.setValue('title', `${type.name} — ${selectedTarget.label}`);
    }
  }, [type, selectedTarget, form]);

  const onSubmit = form.handleSubmit(async (v) => {
    setServerError(null);
    try {
      const mission = await api.request<MissionDetail>('/missions', {
        method: 'POST',
        idempotencyKey,
        body: {
          missionTypeId: v.missionTypeId,
          title: v.title,
          ...(v.description ? { description: v.description } : {}),
          agencyId: v.agencyId,
          targetType: targetKind,
          targetId: v.targetId,
          ...(multi ? { collectorCode: collector, clientIds: picked.map((c) => c.id) } : {}),
          ...(v.assignedToId ? { assignedToId: v.assignedToId } : {}),
          scheduledStartAt: doualaLocalToIso(v.date, v.start),
          scheduledEndAt: doualaLocalToIso(v.date, v.end),
          priority: v.priority,
          ...(v.duplicateJustification ? { duplicateJustification: v.duplicateJustification } : {}),
        },
      });
      router.push(`/missions/${mission.id}`);
    } catch (e) {
      setServerError(
        e instanceof ApiClientError ? e.message : 'Création impossible pour le moment.',
      );
    }
  });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <Link href="/missions" className="text-cecaw-blue-700 inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> Retour aux missions
      </Link>
      <PageHeader
        title="Nouvelle mission"
        description="Planifier une intervention terrain et l’affecter à un agent."
      />
      <Card>
        <CardContent className="py-5">
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="missionTypeId">Type de mission</Label>
                <Select
                  id="missionTypeId"
                  aria-invalid={!!errors.missionTypeId}
                  {...form.register('missionTypeId', {
                    onChange: () => {
                      resetPortfolio();
                      setSelectedTarget(null);
                    },
                  })}
                >
                  <option value="">Choisir…</option>
                  {(types.data ?? [])
                    .filter((t) => t.domain !== 'CONTROL')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </Select>
                <FieldError message={errors.missionTypeId?.message} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="agencyId">Agence</Label>
                <Select
                  id="agencyId"
                  aria-invalid={!!errors.agencyId}
                  {...form.register('agencyId', { onChange: resetPortfolio })}
                >
                  {scope.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
                <FieldError message={errors.agencyId?.message} />
              </div>
            </div>

            {multi && (
              <label>
                Collecteur AUXOBANK
                <Select
                  value={collector}
                  onChange={(e) => {
                    resetPortfolio();
                    setCollector(e.target.value);
                  }}
                >
                  <option value="">Choisir un collecteur…</option>
                  {collectors.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} ({c.id})
                    </option>
                  ))}
                </Select>
                {collectors.isError
                  ? 'Chargement des collecteurs impossible.'
                  : collectors.data?.length === 0
                    ? 'Aucun portefeuille AUXOBANK importé pour cette agence.'
                    : ''}
              </label>
            )}
            <fieldset
              className="flex flex-col gap-2"
              disabled={!targetKind || (multi && !collector)}
            >
              <legend className="text-sm font-medium">
                {targetKind === 'PROSPECT'
                  ? 'Prospect visé'
                  : multi
                    ? 'Clients à visiter (' + picked.length + ')'
                    : 'Client visé'}
                {!targetKind && (
                  <span className="text-cecaw-gray-500"> (choisir d’abord le type)</span>
                )}
              </legend>
              <Input
                placeholder="Rechercher par nom ou référence…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Rechercher une cible"
              />
              <div
                className="border-cecaw-gray-300 max-h-56 overflow-y-auto rounded-md border bg-white"
                role={multi ? 'group' : 'radiogroup'}
                aria-label="Cibles"
              >
                {(targets.data ?? []).map((t) => (
                  <label
                    key={t.id}
                    className="hover:bg-cecaw-blue-50 flex cursor-pointer items-center gap-2 px-3 py-2 text-sm"
                  >
                    <input
                      type={multi ? 'checkbox' : 'radio'}
                      value={t.id}
                      checked={multi ? picked.some((c) => c.id === t.id) : values.targetId === t.id}
                      onChange={() => {
                        if (multi) {
                          const next = picked.some((c) => c.id === t.id)
                            ? picked.filter((c) => c.id !== t.id)
                            : [...picked, t];
                          setPicked(next);
                          form.setValue('targetId', next[0]?.id ?? '', { shouldValidate: true });
                          setSelectedTarget(
                            next.length
                              ? {
                                  id: collector,
                                  label:
                                    collectors.data?.find((c) => c.id === collector)?.label ??
                                    collector,
                                  detail: '',
                                }
                              : null,
                          );
                          return;
                        }
                        form.setValue('targetId', t.id, { shouldValidate: true });
                        setSelectedTarget(t);
                      }}
                    />
                    <span className="font-medium">{t.label}</span>
                    <span className="text-cecaw-gray-500 text-xs">{t.detail}</span>
                  </label>
                ))}
                {targetKind && targets.data?.length === 0 && (
                  <p className="text-cecaw-gray-700 px-3 py-2 text-sm">Aucun résultat.</p>
                )}
              </div>
              <FieldError message={errors.targetId?.message} />
            </fieldset>

            <div className="grid gap-4 md:grid-cols-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="date">Date</Label>
                <Input
                  id="date"
                  type="date"
                  aria-invalid={!!errors.date}
                  {...form.register('date')}
                />
                <FieldError message={errors.date?.message} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="start">Début (Douala)</Label>
                <Input id="start" type="time" {...form.register('start')} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="end">Fin (Douala)</Label>
                <Input id="end" type="time" aria-invalid={!!errors.end} {...form.register('end')} />
                <FieldError message={errors.end?.message} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="priority">Priorité</Label>
                <Select id="priority" {...form.register('priority')}>
                  {MISSION_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="assignedToId">Agent affecté</Label>
              <Select id="assignedToId" {...form.register('assignedToId')}>
                <option value="">Ne pas affecter maintenant (mission planifiée)</option>
                {(agents.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.lastName} {a.firstName} ({a.employeeCode})
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="title">Objet</Label>
              <Input id="title" aria-invalid={!!errors.title} {...form.register('title')} />
              <FieldError message={errors.title?.message} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="description">Instructions (facultatif)</Label>
              <Textarea id="description" {...form.register('description')} />
            </div>

            {(duplicates.data?.length ?? 0) > 0 && (
              <Alert tone="warning">
                <div className="flex items-start gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <div className="flex flex-1 flex-col gap-2">
                    <p className="font-semibold">
                      Une ou plusieurs missions visent déjà cette cible à des dates proches :
                    </p>
                    <ul className="list-disc pl-5">
                      {duplicates.data!.map((d) => (
                        <li key={d.id}>
                          {d.reference} —{' '}
                          {d.scheduledStartAt ? formatDateTimeDouala(d.scheduledStartAt) : '—'}
                          {d.assignedTo ? ` — ${d.assignedTo}` : ''}
                        </li>
                      ))}
                    </ul>
                    <p>
                      Vous pouvez tout de même créer la mission ; une justification facilite la
                      coordination.
                    </p>
                    <Textarea
                      aria-label="Justification"
                      placeholder="Justification (facultative)"
                      {...form.register('duplicateJustification')}
                    />
                  </div>
                </div>
              </Alert>
            )}

            {serverError && <Alert tone="danger">{serverError}</Alert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => router.push('/missions')}>
                Annuler
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Création…' : 'Créer la mission'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
