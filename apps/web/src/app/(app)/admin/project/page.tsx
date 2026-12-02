'use client';
import {
  PROJECT_TASK_STATUSES,
  PROJECT_TASK_LABELS,
  projectTaskCreateSchema,
  type ProjectTask,
  type ProjectTaskCreate,
} from '@cecaw/shared';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, Textarea } from '@/components/ui/form-controls';
import { Pagination } from '@/components/ui/pagination';
import { PageHeader, ErrorState, Loading } from '@/components/ui/states';
import { Alert } from '@/components/ui/alert';
import { useSession } from '@/features/auth/use-session';
import {
  useProjectTasks,
  useCreateProjectTask,
  useUpdateProjectTask,
  useProjectStats,
} from '@/features/admin/administration-api';
import { can } from '@/lib/permissions';
type Status = (typeof PROJECT_TASK_STATUSES)[number];
const PRIORITIES = { LOW: 'Basse', NORMAL: 'Normale', HIGH: 'Haute', URGENT: 'Urgente' } as const;
function TaskCard({ task, editable }: { task: ProjectTask; editable: boolean }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [module, setModule] = useState(task.module);
  const [platforms, setPlatforms] = useState(task.platforms);
  const [tags, setTags] = useState(task.tags.join(', '));
  const [description, setDescription] = useState(task.description);
  const [ownerLabel, setOwner] = useState(task.ownerLabel);
  const [dueDate, setDue] = useState(task.dueDate ?? '');
  const [priority, setPriority] = useState(task.priority);
  const [status, setStatus] = useState(task.status);
  const [reason, setReason] = useState('');
  const save = useUpdateProjectTask(task.id);
  return (
    <Card className="p-3">
      {editing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(
              {
                title,
                module,
                platforms,
                tags: tags
                  .split(',')
                  .map((t) => t.trim())
                  .filter(Boolean),
                description,
                ownerLabel,
                dueDate: dueDate || null,
                priority,
                status,
                reason,
                revision: task.revision,
              },
              { onSuccess: () => setEditing(false) },
            );
          }}
        >
          <label className="text-xs">
            Titre
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              minLength={3}
              maxLength={200}
            />
          </label>
          <label className="text-xs">
            Module
            <Input
              value={module}
              onChange={(e) => setModule(e.target.value)}
              maxLength={80}
              required
            />
          </label>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="text-xs">Plateformes</legend>
            {(['WEB', 'MOBILE', 'API', 'TRANSVERSE'] as const).map((v) => (
              <label key={v} className="text-xs">
                <input
                  type="checkbox"
                  checked={platforms.includes(v)}
                  onChange={(e) =>
                    setPlatforms((old) =>
                      e.target.checked ? [...old, v] : old.filter((p) => p !== v),
                    )
                  }
                />{' '}
                {v}
              </label>
            ))}
          </fieldset>
          <label className="text-xs">
            Étiquettes (séparées par des virgules)
            <Input value={tags} onChange={(e) => setTags(e.target.value)} />
          </label>
          <label className="text-xs">
            Description
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={5000}
            />
          </label>
          <label className="text-xs">
            Responsable
            <Input value={ownerLabel} onChange={(e) => setOwner(e.target.value)} maxLength={120} />
          </label>
          <label className="text-xs">
            Échéance
            <Input type="date" value={dueDate} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label className="text-xs">
            Priorité
            <Select
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
            >
              {Object.entries(PRIORITIES).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </label>
          <label className="text-xs">
            Statut
            <Select
              aria-label="Statut"
              value={status}
              onChange={(e) => setStatus(e.target.value as Status)}
            >
              {PROJECT_TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PROJECT_TASK_LABELS[s]}
                </option>
              ))}
            </Select>
          </label>
          <label className="text-xs">
            Motif de modification
            <Input
              required
              minLength={3}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Button disabled={save.isPending}>Enregistrer</Button>
          <Button
            variant="secondary"
            type="button"
            disabled={save.isPending}
            onClick={() => setEditing(false)}
          >
            Annuler
          </Button>
          {save.isError && <ErrorState error={save.error} />}
        </form>
      ) : (
        <>
          <h3 className="font-semibold text-cecaw-blue-900 break-words">{task.title}</h3>
          <p className="mt-1 text-xs text-cecaw-gray-700">{task.module}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {task.platforms.map((p) => (
              <span key={p} className="rounded bg-cecaw-blue-50 px-2 py-1 text-[10px]">
                {p}
              </span>
            ))}
            {task.tags.map((t) => (
              <span key={t} className="rounded bg-cecaw-gray-100 px-2 py-1 text-[10px]">
                {t}
              </span>
            ))}
          </div>
          {task.description && (
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">{task.description}</p>
          )}
          <p className="mt-2 text-xs">Responsable : {task.ownerLabel || 'Non désigné'}</p>
          <p className="mt-1 text-xs">Priorité : {PRIORITIES[task.priority]}</p>
          {task.dueDate && (
            <p className="mt-1 text-xs">
              Échéance :{' '}
              {new Date(`${task.dueDate}T00:00:00Z`).toLocaleDateString('fr-FR', {
                timeZone: 'Africa/Douala',
              })}
            </p>
          )}
          {editable && (
            <Button className="mt-3" variant="secondary" size="sm" onClick={() => setEditing(true)}>
              Modifier / déplacer
            </Button>
          )}
        </>
      )}
    </Card>
  );
}
function TaskColumn({
  status,
  editable,
  filters,
}: {
  status: Status;
  editable: boolean;
  filters: Record<string, string>;
}) {
  const [page, setPage] = useState(1);
  const tasks = useProjectTasks(status, page, true, filters);
  return (
    <section
      className={`min-w-0 rounded-xl border p-2 [&_nav]:flex-wrap [&_nav]:gap-2 ${status === 'DONE' ? 'border-emerald-300 bg-emerald-50/50' : status === 'BLOCKED' ? 'border-red-300 bg-red-50/50' : status === 'IN_PROGRESS' ? 'border-amber-300 bg-amber-50/50' : status === 'REVIEW' ? 'border-blue-300 bg-blue-50/50' : 'border-cecaw-gray-300 bg-cecaw-gray-100'}`}
      aria-label={PROJECT_TASK_LABELS[status]}
    >
      <h2 className="mb-3 flex justify-between text-sm font-semibold text-cecaw-blue-900">
        <span>{PROJECT_TASK_LABELS[status]}</span>
        <span>{tasks.isSuccess ? tasks.data.total : '…'}</span>
      </h2>
      {tasks.isPending ? (
        <Loading />
      ) : tasks.isError ? (
        <ErrorState error={tasks.error} />
      ) : (
        <div className="flex flex-col gap-3">
          {tasks.data.items.map((t) => (
            <TaskCard key={`${t.id}:${t.revision}`} task={t} editable={editable} />
          ))}
          {!tasks.data.items.length && (
            <p className="py-4 text-sm text-cecaw-gray-700">Aucune tâche.</p>
          )}
          <Pagination page={page} pageSize={20} total={tasks.data.total} onPage={setPage} />
        </div>
      )}
    </section>
  );
}
function NewTask({ onClose }: { onClose: () => void }) {
  const key = useRef<string | null>(null);
  const [pendingBody, setPendingBody] = useState<ProjectTaskCreate | null>(null);
  const create = useCreateProjectTask();
  const [error, setError] = useState('');
  return (
    <Card className="max-w-2xl p-4">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError('');
          if (pendingBody) {
            create.mutate(pendingBody, { onSuccess: onClose });
            return;
          }
          const form = new FormData(e.currentTarget);
          key.current ??= crypto.randomUUID();
          const result = projectTaskCreateSchema.safeParse({
            title: form.get('title'),
            module: form.get('module') || 'Général',
            platforms: form.getAll('platforms'),
            tags: String(form.get('tags') || '')
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean),
            description: form.get('description'),
            ownerLabel: form.get('ownerLabel'),
            dueDate: form.get('dueDate') || null,
            priority: form.get('priority'),
            idempotencyKey: key.current,
          });
          if (!result.success) {
            setError(result.error.issues[0]?.message ?? 'Formulaire invalide.');
            return;
          }
          // Après un échec réseau, on rejoue exactement la même création avec la même clé.
          setPendingBody(result.data);
          create.mutate(result.data, { onSuccess: onClose });
        }}
      >
        <h2 className="font-semibold">Nouvelle tâche du projet</h2>
        <fieldset disabled={create.isPending || !!pendingBody} className="flex flex-col gap-3">
          <label className="text-sm">
            Titre
            <Input name="title" required minLength={3} maxLength={200} />
          </label>
          <label className="text-sm">
            Module
            <Input name="module" defaultValue="Général" maxLength={80} required />
          </label>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="text-sm">Plateformes</legend>
            {(['WEB', 'MOBILE', 'API', 'TRANSVERSE'] as const).map((v) => (
              <label key={v} className="text-sm">
                <input
                  type="checkbox"
                  name="platforms"
                  value={v}
                  defaultChecked={v === 'TRANSVERSE'}
                />{' '}
                {v}
              </label>
            ))}
          </fieldset>
          <label className="text-sm">
            Étiquettes
            <Input name="tags" placeholder="sécurité, terrain…" />
          </label>
          <label className="text-sm">
            Description
            <Textarea name="description" maxLength={5000} />
          </label>
          <label className="text-sm">
            Responsable
            <Input name="ownerLabel" maxLength={120} />
          </label>
          <label className="text-sm">
            Échéance
            <Input type="date" name="dueDate" />
          </label>
          <label className="text-sm">
            Priorité
            <Select name="priority" defaultValue="NORMAL">
              {Object.entries(PRIORITIES).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </label>
        </fieldset>
        {error && (
          <p role="alert" className="text-status-danger text-sm">
            {error}
          </p>
        )}
        {create.isError && <ErrorState error={create.error} />}
        <div className="flex gap-2">
          <Button disabled={create.isPending}>
            {create.isPending
              ? 'Enregistrement…'
              : pendingBody
                ? 'Réessayer la création'
                : 'Créer la tâche'}
          </Button>
          <Button type="button" variant="secondary" disabled={create.isPending} onClick={onClose}>
            Fermer
          </Button>
        </div>
      </form>
    </Card>
  );
}
export default function ProjectKanbanPage() {
  const { data } = useSession();
  const p = data?.user.permissions ?? [];
  const read = can(p, 'project', 'read');
  const editable = can(p, 'project', 'manage');
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const [platform, setPlatform] = useState('');
  const [priority, setPriority] = useState('');
  const [module, setModule] = useState('');
  const [mode, setMode] = useState<'kanban' | 'modules'>('kanban');
  const filters = { q, platform, priority, module };
  const stats = useProjectStats(filters, read);
  if (!read) return <Alert tone="danger">Vous n’avez pas accès au suivi du projet.</Alert>;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title="Tableau de bord du projet"
        description="Suivi de réalisation de CECAW 360 : modules, plateformes, priorités et validation des travaux."
        actions={
          editable && !creating ? (
            <Button onClick={() => setCreating(true)}>Nouvelle tâche</Button>
          ) : undefined
        }
      />
      {stats.isError ? (
        <ErrorState error={stats.error} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: 'Progression de la sélection',
              value:
                stats.data?.progress === null ? '—' : stats.data ? `${stats.data.progress} %` : '…',
              detail: stats.data
                ? `${stats.data.done} / ${stats.data.total} tâches terminées`
                : 'Chargement',
              tone: 'border-cecaw-blue-300 bg-cecaw-blue-50',
            },
            {
              label: 'En cours / à valider',
              value: stats.data?.working ?? '…',
              detail: 'Travaux et revues en cours',
              tone: 'border-cecaw-gray-300 bg-white',
            },
            {
              label: 'Bloqués',
              value: stats.data?.blocked ?? '…',
              detail: 'Décisions ou dépendances à lever',
              tone: 'border-amber-300 bg-amber-50',
            },
            {
              label: 'Urgents non terminés',
              value: stats.data?.urgentOutstanding ?? '…',
              detail: 'Priorité urgente',
              tone: 'border-red-300 bg-red-50',
            },
          ].map((c) => (
            <div key={c.label} className={`rounded-xl border p-4 ${c.tone}`}>
              <p className="text-xs text-cecaw-gray-700">{c.label}</p>
              <p className="mt-2 text-2xl font-bold text-cecaw-blue-900">{c.value}</p>
              <p className="mt-2 text-xs text-cecaw-gray-700">{c.detail}</p>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={mode === 'kanban' ? 'primary' : 'secondary'}
          onClick={() => setMode('kanban')}
        >
          Kanban
        </Button>
        <Button
          variant={mode === 'modules' ? 'primary' : 'secondary'}
          onClick={() => setMode('modules')}
        >
          Par module
        </Button>
        <Input
          className="min-w-48 flex-1"
          aria-label="Rechercher une tâche"
          placeholder="Rechercher une tâche, un module, un responsable…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          className="w-auto"
          aria-label="Priorité du tableau"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
        >
          <option value="">Toutes priorités</option>
          {Object.entries(PRIORITIES).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Input
          className="w-44"
          aria-label="Filtrer par module"
          placeholder="Module exact…"
          value={module}
          onChange={(e) => setModule(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2" aria-label="Plateformes">
        <span className="mr-2 text-xs uppercase text-cecaw-gray-700">Plateforme</span>
        {[
          ['', 'Toutes'],
          ['WEB', 'Web'],
          ['MOBILE', 'Mobile terrain'],
          ['API', 'API'],
          ['TRANSVERSE', 'Transverse'],
        ].map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={platform === v}
            onClick={() => setPlatform(v!)}
            className={`rounded-full border px-3 py-2 text-xs ${platform === v ? 'bg-cecaw-blue-900 text-white' : 'bg-white text-cecaw-blue-900'}`}
          >
            {l}
          </button>
        ))}
        <span className="ml-auto text-xs text-cecaw-gray-700">
          {stats.data?.total ?? '…'} tâche(s) affichée(s)
        </span>
      </div>
      {creating && <NewTask onClose={() => setCreating(false)} />}
      {mode === 'kanban' ? (
        <div
          className="grid min-w-0 grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-5"
          role="region"
          aria-label="Tableau de bord du projet par statut"
        >
          {PROJECT_TASK_STATUSES.map((status) => (
            <TaskColumn
              key={`${status}:${JSON.stringify(filters)}`}
              status={status}
              editable={editable}
              filters={filters}
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {stats.data?.modules.map((m) => (
            <Card key={m.name} className="p-4">
              <h2 className="font-semibold">{m.name}</h2>
              <p className="mt-2 text-sm">
                {m.done} / {m.total} tâches terminées
              </p>
              <progress className="mt-2 w-full" max={m.total} value={m.done} />
              <Button
                className="mt-3"
                variant="secondary"
                onClick={() => {
                  setModule(m.name);
                  setMode('kanban');
                }}
              >
                Voir les tâches du module
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
