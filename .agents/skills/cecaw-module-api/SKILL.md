---
name: cecaw-module-api
description: Créer ou étendre un module métier de l'API Fastify CECAW 360 (routes, contrôleur, service, repository, policy, schémas Zod partagés, OpenAPI, audit, tests RBAC).
---

# Module API CECAW 360

Cible : `apps/api/src/modules/<module>/` dans le monorepo pnpm/Turborepo (Fastify + Prisma + Zod, TypeScript strict).

## Étapes

1. **Examiner l'existant** : lire un module déjà réalisé (ex. `missions`) et réutiliser ses conventions, helpers d'erreur, plugin d'auth et pagination. Ne pas réinventer.

2. **Schémas partagés d'abord** dans `packages/shared/src/schemas/<module>.ts` :
   - Schémas Zod d'entrée (create/update/query) et de sortie.
   - Enums de statut dans `packages/shared/src/enums/`.
   - Si le module a un cycle de vie, transitions autorisées dans `packages/shared/src/workflows/` (une seule source de vérité utilisée par web, mobile et API).
   - Permissions dans `packages/shared/src/permissions/` au format `resource:action:scope`.

3. **Fichiers du module** :
   - `<module>.routes.ts` — déclaration des routes sous `/api/v1`, schémas OpenAPI dérivés des Zod, `preHandler` d'auth + permission.
   - `<module>.controller.ts` — parsing/validation, appel du service, mapping HTTP. Aucune règle métier.
   - `<module>.service.ts` — règles métier, transactions Prisma (`$transaction`) pour les opérations critiques, émission des événements d'audit.
   - `<module>.repository.ts` — accès Prisma uniquement ; toutes les requêtes de liste acceptent un filtre de périmètre d'agence obligatoire.
   - `<module>.policy.ts` — `canRead/canCreate/canUpdate…(user, entity)` vérifiant permission ET périmètre d'agence ET séparation des tâches si applicable.
   - `<module>.test.ts` — voir étape 5.

4. **Conventions obligatoires** :
   - Pagination (`page`, `pageSize` borné), tri whitelisté.
   - Erreurs structurées `{ code, message, requestId, details? }`, messages utilisateur en français.
   - Codes HTTP : 400 validation, 401 non authentifié, 403 interdit, 404 hors périmètre ou absent, 409 conflit / transition illégale / idempotence, 422 règle métier.
   - `Idempotency-Key` sur les POST de création sensibles (missions, visites, rapports, preuves, promesses) ; clé unique en base.
   - Journalisation `AuditEvent` pour toute action listée en section 5.5 du cahier des charges.
   - Aucune donnée personnelle dans les logs pino.
   - Pas de `any` non justifié.

5. **Tests (Vitest + base de test)** au minimum :
   - Cas nominal par route.
   - Validation refusée (400).
   - Accès sans jeton (401) et jeton révoqué.
   - **Accès interagences refusé** en changeant l'ID dans l'URL.
   - Transition illégale refusée (si workflow).
   - Rejeu avec la même Idempotency-Key → pas de doublon.

6. **Valider** : `pnpm typecheck`, `pnpm lint`, `pnpm test --filter api`. Vérifier que la doc OpenAPI (`/docs`) expose les nouvelles routes.

7. **Tracer** : mettre à jour `docs/business/TRACEABILITY_MATRIX.md` pour les exigences F-0xx concernées (fichiers, routes, tests, état). N'indiquer TESTED que si les tests passent réellement.

Terminer en appliquant le skill `cecaw-garde-fous-metier` sur le diff.
