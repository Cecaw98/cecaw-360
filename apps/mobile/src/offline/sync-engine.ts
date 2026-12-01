// Moteur de synchronisation de la file hors connexion (§4.13, règle 9).
// - séquentiel, dans l'ordre de création, en respectant les dépendances (dependsOn) ;
// - la clé d'idempotence de chaque opération est réutilisée à chaque tentative ;
// - un succès n'est affiché que lorsque le SERVEUR a confirmé (statut SYNCED) ;
// - 401 : arrêt (reconnexion requise) ; 5xx / réseau : nouvelle tentative avec attente
//   croissante plafonnée ; 409 métier : CONFLICT ; autre 4xx : SYNC_ERROR (pas de rejeu auto).
import { type KeyProvider, open, openBytes } from './crypto';
import type { CecawDb, OutboxOperation } from './db';

export type TransportResult =
  | { ok: true; status: number; body: unknown }
  | { ok: false; status: number; code: string; message: string; details?: unknown };

export interface Transport {
  send(op: OutboxOperation, path: string, body: unknown | FormData): Promise<TransportResult>;
}

export interface SyncReport {
  synced: number;
  pending: number;
  conflicts: number;
  errors: number;
  stoppedForAuth: boolean;
}

const MAX_BACKOFF_MS = 5 * 60_000;
export const backoffMs = (attempts: number) =>
  Math.min(MAX_BACKOFF_MS, 2_000 * 2 ** Math.max(0, attempts - 1));

const PLACEHOLDER = /\{op:([^}]+)\}/g;

/** Message affiché pour un 409 de conflit métier. */
function conflictMessage(op: OutboxOperation, message: string) {
  const prefix: Partial<Record<OutboxOperation['type'], string>> = {
    MISSION_START: 'Démarrage refusé par le serveur',
    REPORT_SUBMIT: 'Soumission refusée par le serveur',
    VISIT_CHECK_OUT: 'Fin de visite refusée par le serveur',
    ACTION_START: 'Démarrage de l’action refusé par le serveur',
    ACTION_COMPLETE: 'Réalisation de l’action refusée par le serveur',
  };
  return `${prefix[op.type] ?? 'Conflit'} : ${message}`;
}

export class SyncEngine {
  private running: Promise<SyncReport> | null = null;

  constructor(
    private readonly db: CecawDb,
    private readonly keys: KeyProvider,
    private readonly transport: Transport,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /**
   * Une seule synchronisation à la fois. Un appel pendant une synchronisation en cours demande un
   * nouveau passage dès la fin de celle-ci : le passage en cours lit la file à son démarrage et
   * ignorerait sinon l'opération qui vient d'être mise en file (elle aurait attendu le passage
   * périodique). La promesse rendue ne se résout qu'après ce nouveau passage.
   */
  sync(options: { force?: boolean } = {}): Promise<SyncReport> {
    const force = options.force ?? false;
    if (this.running) {
      this.rerun = true;
      this.rerunForce ||= force;
      return this.running;
    }
    this.running = (async () => {
      let report = await this.run(force);
      while (this.rerun) {
        const again = this.rerunForce;
        this.rerun = false;
        this.rerunForce = false;
        report = await this.run(again);
      }
      return report;
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private rerun = false;
  private rerunForce = false;

  private async run(force: boolean): Promise<SyncReport> {
    const report: SyncReport = {
      synced: 0,
      pending: 0,
      conflicts: 0,
      errors: 0,
      stoppedForAuth: false,
    };
    const ops = await this.db.outbox.orderBy('createdAt').toArray();
    const byId = new Map(ops.map((o) => [o.opId, o]));

    for (const op of ops) {
      if (op.status === 'SYNCED' || op.status === 'CONFLICT' || op.status === 'SYNC_ERROR')
        continue;
      if (!force && op.nextAttemptAt > this.now()) {
        report.pending += 1;
        continue;
      }
      // Dépendances : toutes doivent être confirmées par le serveur.
      const deps = op.dependsOn.map((id) => byId.get(id));
      const blocked = deps.find((d) => !d || d.status !== 'SYNCED');
      if (blocked) {
        const failed =
          blocked && (blocked.status === 'CONFLICT' || blocked.status === 'SYNC_ERROR');
        await this.update(op, {
          status: 'PENDING_SYNC',
          lastError: failed
            ? 'Bloquée : une opération précédente est en erreur ou en conflit.'
            : 'En attente d’une opération précédente.',
        });
        report.pending += 1;
        continue;
      }
      const path = op.path.replace(PLACEHOLDER, (_m, id: string) => byId.get(id)?.serverId ?? '');

      await this.update(op, { status: 'SYNCING' });
      let result: TransportResult;
      try {
        result = await this.transport.send(op, path, await this.bodyOf(op, byId));
      } catch {
        result = { ok: false, status: 0, code: 'NETWORK_ERROR', message: 'Serveur injoignable.' };
      }

      if (result.ok) {
        const serverId = (result.body as { id?: string } | null)?.id;
        await this.update(op, {
          status: 'SYNCED',
          serverId,
          syncedAt: new Date(this.now()).toISOString(),
          lastError: undefined,
        });
        report.synced += 1;
        continue;
      }
      if (result.status === 401) {
        await this.update(op, {
          status: 'PENDING_SYNC',
          lastError: 'Session expirée : reconnectez-vous pour synchroniser.',
        });
        report.stoppedForAuth = true;
        report.pending += 1;
        break;
      }
      if (result.status === 0 || result.status >= 500 || result.status === 429) {
        const attempts = op.attempts + 1;
        await this.update(op, {
          status: 'PENDING_SYNC',
          attempts,
          nextAttemptAt: this.now() + backoffMs(attempts),
          lastError: result.message,
        });
        report.pending += 1;
        // Réseau indisponible : inutile d'essayer les opérations suivantes maintenant.
        if (result.status === 0) break;
        continue;
      }
      // Brouillon déjà créé sur le serveur (autre terminal, clé perdue) : appliqué, on reprend son id.
      const existingId = (result.details as { reportId?: string } | undefined)?.reportId;
      if (op.type === 'REPORT_CREATE' && result.status === 409 && existingId) {
        await this.update(op, {
          status: 'SYNCED',
          serverId: existingId,
          syncedAt: new Date(this.now()).toISOString(),
          lastError: undefined,
        });
        report.synced += 1;
        continue;
      }
      if (result.status === 409) {
        await this.update(op, {
          status: 'CONFLICT',
          lastError: conflictMessage(op, result.message),
        });
        report.conflicts += 1;
        continue;
      }
      await this.update(op, { status: 'SYNC_ERROR', lastError: result.message });
      report.errors += 1;
    }
    return report;
  }

  private async bodyOf(
    op: OutboxOperation,
    byId: Map<string, OutboxOperation>,
  ): Promise<unknown | FormData> {
    const payload = await open<Record<string, unknown>>(this.keys, op.payload);
    // Identifiants serveur connus seulement après synchronisation des dépendances.
    for (const [k, v] of Object.entries(payload)) {
      if (typeof v === 'string' && v.startsWith('{op:'))
        payload[k] = byId.get(v.slice(4, -1))?.serverId ?? v;
    }
    if (op.type !== 'EVIDENCE_UPLOAD' || !op.blobId) return payload;
    const blob = await this.db.blobs.get(op.blobId);
    if (!blob) throw new Error('Photo locale introuvable.');
    const form = new FormData();
    for (const [k, v] of Object.entries(payload))
      if (v !== undefined && v !== null) form.append(k, String(v));
    form.append(
      'file',
      new Blob([await openBytes(this.keys, blob.sealed)], { type: blob.mimeType }),
      blob.fileName,
    );
    return form;
  }

  private async update(op: OutboxOperation, changes: Partial<OutboxOperation>) {
    await this.db.outbox.update(op.opId, changes);
    Object.assign(op, changes); // la copie en mémoire sert au contrôle des dépendances
    return changes;
  }

  /** Remet une opération en erreur dans la file (action manuelle de l'agent). */
  async retry(opId: string) {
    await this.db.outbox.update(opId, {
      status: 'PENDING_SYNC',
      nextAttemptAt: 0,
      lastError: undefined,
    });
  }
}
