import { useLiveQuery } from 'dexie-react-hooks';
import { type OutboxOperation, db } from './db';

/** Opérations de la file (toutes, ou celles d'un objet local), mises à jour en direct. */
export function useOutboxState(entityLocalId?: string): OutboxOperation[] | undefined {
  return useLiveQuery(
    () =>
      entityLocalId
        ? db.outbox.where('entityLocalId').equals(entityLocalId).sortBy('createdAt')
        : db.outbox.orderBy('createdAt').reverse().toArray(),
    [entityLocalId],
  );
}
export function useOutbox(entityLocalId?: string): OutboxOperation[] {
  return useOutboxState(entityLocalId) ?? [];
}

export function usePendingCount(): number {
  return useLiveQuery(() => db.outbox.where('status').notEqual('SYNCED').count(), []) ?? 0;
}

export function useLocalVisit(missionId: string) {
  return useLiveQuery(() => db.visits.get(missionId), [missionId]);
}
