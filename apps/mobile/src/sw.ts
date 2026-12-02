/// <reference lib="webworker" />
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { BACKGROUND_SYNC_TAG, synchronizeOwnedOutbox } from './offline/runtime';
declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
// Cache du shell uniquement : aucune réponse bancaire ni réponse API dans le cache HTTP.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }),
);
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
self.addEventListener('sync', (event: Event) => {
  const syncEvent = event as Event & { tag: string; waitUntil(promise: Promise<unknown>): void };
  if (syncEvent.tag !== BACKGROUND_SYNC_TAG) return;
  syncEvent.waitUntil(
    (async () => {
      const report = await synchronizeOwnedOutbox(true);
      // Une panne réseau laisse l’événement en échec pour permettre une nouvelle tentative du navigateur.
      // Une session expirée nécessite une reconnexion ; aucune transmission avec le compte d’un tiers.
      if (report.pending && !report.stoppedForAuth)
        throw new Error('Transmission différée : réseau ou serveur indisponible.');
    })(),
  );
});
