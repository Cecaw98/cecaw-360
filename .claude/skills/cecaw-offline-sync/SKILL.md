---
name: cecaw-offline-sync
description: Ajouter ou modifier une opération hors connexion dans la PWA mobile CECAW 360 (Dexie, file de synchronisation, Idempotency-Key, états LOCAL_SAVED à SYNCED/CONFLICT) avec son pendant côté API.
---

# Hors connexion et synchronisation — PWA CECAW 360

Cible : `apps/mobile/src/offline/` (Dexie/IndexedDB, Workbox) et l'endpoint API correspondant.

## 1. Modèle local

- Base Dexie unique `cecaw360` versionnée (`db.version(n).stores(...)`) ; toute évolution = nouvelle version avec migration, jamais de suppression silencieuse des brouillons.
- Tables : `drafts` (brouillons de rapports), `outbox` (file d'opérations), `cache` (missions du jour, fiches minimales).
- **Minimisation** : ne stocker que le nécessaire à la mission du jour (nom affiché, adresse, lieux, références) ; pas de soldes détaillés, pas de pièces d'identité. Purger le cache à la déconnexion et après expiration.
- Chiffrer les données sensibles si un mécanisme fiable est disponible (WebCrypto avec clé dérivée de la session) ; documenter les limites dans `docs/security/SECURITY_NOTES.md` (terminal partagé ou compromis).
- Jamais de JWT longue durée en IndexedDB/localStorage.

## 2. Opération en file (outbox)

Chaque opération :

```ts
{ opId: uuid, idempotencyKey: uuid, type: 'VISIT_CHECK_IN' | 'VISIT_CHECK_OUT' | 'REPORT_SAVE' | 'REPORT_SUBMIT' | 'EVIDENCE_UPLOAD' | 'PROMISE_CREATE' | …,
  entityLocalId, payload, recordedAtDevice, dependsOn?: opId[],
  status: 'LOCAL_SAVED' | 'PENDING_SYNC' | 'SYNCING' | 'SYNCED' | 'SYNC_ERROR' | 'CONFLICT',
  attempts, lastError?, serverId? }
```

- `idempotencyKey` généré une fois à la création et réutilisé à chaque tentative.
- Respecter `dependsOn` (check-in → rapport → preuve → soumission).
- Les horodatages terminal sont capturés à l'action, jamais au moment de l'envoi.

## 3. Moteur de synchronisation

- Déclenché par : retour réseau (`online`), ouverture de l'app, action manuelle « Synchroniser ».
- Traitement séquentiel par dépendance, backoff exponentiel plafonné, arrêt sur 401 (reconnexion requise).
- Codes serveur : 2xx → SYNCED + serverId ; 409 avec même idempotencyKey → considérer déjà appliqué (SYNCED) ; 409 de conflit métier (rapport déjà soumis, mission réaffectée, annulée) → CONFLICT avec message FR ; 4xx validation → SYNC_ERROR non rejoué automatiquement ; 5xx/réseau → PENDING_SYNC et nouvelle tentative.
- **Ne jamais afficher « Envoyé » tant que le statut n'est pas SYNCED.**

## 4. Côté API

- L'endpoint accepte l'en-tête `Idempotency-Key` ; table `IdempotencyRecord` (clé unique, userId, route, hash de la requête, réponse). Même clé + même requête → renvoyer la réponse stockée ; même clé + requête différente → 422.
- Enregistrer `recordedAtDevice` (fourni), `receivedAtServer` et `syncedAtServer` (serveur), et `offlineFlag`.
- Signaler les incohérences temporelles (heure terminal dans le futur, écart anormal) sans rejeter.

## 5. Interface

- Badge d'état par élément (Enregistré localement / En attente / Synchronisation… / Synchronisé / Erreur / Conflit) et écran « Opérations en attente » avec le détail et l'action de résolution.
- Indicateur global de connexion.
- Photos : compression avant mise en file (qualité suffisante pour constat), contrôle de taille et MIME côté client et serveur.

## 6. Tests

- Unitaire (fake-indexeddb + Vitest) : opération créée hors ligne → PENDING_SYNC ; rejouée 3 fois → une seule création côté serveur.
- Intégration API : même Idempotency-Key deux fois → un seul enregistrement.
- E2E Playwright : `context.setOffline(true)`, saisir et soumettre, vérifier l'état « En attente », repasser en ligne, vérifier SYNCED et absence de doublon.
- Conflit : rapport déjà soumis côté serveur → CONFLICT affiché.

Terminer par `cecaw-garde-fous-metier`.
