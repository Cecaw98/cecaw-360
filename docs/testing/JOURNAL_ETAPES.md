# Journal des étapes — CECAW 360

Entrées ajoutées à la fin de chaque étape. Les entrées précédentes ne sont jamais réécrites.

---

## Compte rendu — Étape 1 : Initialisation, base de données et authentification

**Date** : 27/11/2026 (objectif calendrier D-011 : 30/11). **Commits** : `10541f0` → clôture de l'étape.

**Fichiers créés / modifiés** :

- Racine : `package.json`, `pnpm-workspace.yaml` (scripts d'installation autorisés : Prisma, esbuild), `turbo.json`, `.gitignore`, `.gitattributes`, `.editorconfig`, `.prettierrc.json`, `.env.example`, `docker-compose.yml`, `README.md`, `README_DEMO.md`, `LICENSES.md`.
- `packages/config` (TypeScript strict, ESLint), `packages/shared` (enums, permissions, workflow des missions, seuils, dates, schémas Zod, client API), `packages/ui` (jetons §2.7, bandeau démo, emplacement de logo).
- `packages/database` : `prisma/schema.prisma`, migrations `init` et `protections_append_only`, `prisma.config.ts`, garde d'environnement, scripts `db:setup` / `db:migrate` / `db:reset:demo` / `demo:check`, seed (`prisma/seed/*`), tests.
- `apps/api` : configuration, erreurs, audit, auth, organisations/utilisateurs, policies, build esbuild, tests.
- `apps/web` : `/login`, zone authentifiée, accueil. `apps/mobile` : PWA, `/login`, `/today`. `tests/e2e` : Playwright.
- Docs : `docs/business/DECISIONS.md` (D-001 à D-012), `TRACEABILITY_MATRIX.md`, `docs/testing/RECETTE_MVP.md`, `docs/deployment/INSTALLATION.md`, `docs/security/SECURITY_NOTES.md`, ce journal. Correction du skill `cecaw-validation-etape` (chemin du cahier des charges).

**Modules réalisés** :

- Monorepo pnpm 12 + Turborepo ; Git initialisé.
- Schéma Prisma complet (§3 et décisions) appliqué sur PostgreSQL 19 natif ; triggers d'ajout seul et de gel des rapports soumis.
- Rôle applicatif non superutilisateur ; bases DEMO / shadow / test marquées ; garde à trois contrôles.
- Seed déterministe et idempotent : 3 régions, 6 agences, 12 zones, 9 profils, 42 comptes avec périmètres explicites, 600 clients, 250 prospects, lieux, 6 seuils provisoires.
- API : authentification (Argon2id, verrouillage, JWT 15 min en cookie httpOnly, jeton de renouvellement haché avec rotation et révocation de famille, CSRF), audit chaîné, RBAC + périmètre d'agence objet par objet, `/health`, OpenAPI `/docs`.
- Écrans de connexion web et mobile ; PWA installable (manifeste, service worker).

**Commandes exécutées** (racine du monorepo, résultats observés) :

| Commande                         | Résultat                                                                                                                                |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` | OK (lockfile à jour)                                                                                                                    |
| `pnpm lint`                      | 6/6 tâches OK                                                                                                                           |
| `pnpm typecheck`                 | 6/6 tâches OK                                                                                                                           |
| `pnpm test`                      | 3/3 tâches OK — shared 21, database 23, api 28 tests                                                                                    |
| `pnpm build`                     | 4/4 tâches OK (API 391 ko, web Next.js, PWA + service worker)                                                                           |
| `pnpm db:setup` (×2)             | création puis exécution idempotente                                                                                                     |
| `pnpm db:migrate`                | « No pending migrations » sur `cecaw360_demo`                                                                                           |
| `pnpm db:migrate -- --test`      | 2 migrations appliquées sur `cecaw360_test`                                                                                             |
| `pnpm db:reset:demo`             | refusée par la garde en `APP_MODE=PRODUCTION` et sur une autre base ; exécutée une fois avec le consentement explicite de l'utilisateur |
| `pnpm db:seed`                   | 42 comptes, 600 clients, 250 prospects (3,4 s)                                                                                          |
| `pnpm test:e2e`                  | 6/6 (web 3, mobile 3)                                                                                                                   |
| `pnpm demo:check`                | 18/18 contrôles satisfaits                                                                                                              |
| `pnpm dev`                       | API 4000, web 3000 et mobile 3001 répondent 200, puis arrêtés                                                                           |
| `node apps/api/dist/server.js`   | `/health` OK sur la base DEMO, `/docs` 200, connexion CHF-01 → périmètre AG-01 ; journal sans mot de passe ni cookie                    |

**Résultats des tests** : 78 passés / 0 échoué / 0 ignoré (72 Vitest + 6 Playwright).

**Critères d'acceptation** (§7, étape 1) :

| Critère                              | État | Preuve                                                                                                                    |
| ------------------------------------ | ---- | ------------------------------------------------------------------------------------------------------------------------- |
| Installation réussie                 | ✅   | `pnpm install --frozen-lockfile`                                                                                          |
| Base accessible                      | ✅   | `db:setup`, `/health` → `database: ok`, tests d'intégration                                                               |
| Migrations exécutées                 | ✅   | `pnpm db:migrate` (DEMO et test), `demo:check`                                                                            |
| API accessible                       | ✅   | serveur construit démarré, `pnpm dev`, E2E                                                                                |
| Authentification testée              | ✅   | `auth.test.ts` (15), `rate-limit.test.ts`, E2E web et mobile                                                              |
| Interdiction des accès non autorisés | ✅   | `rbac.test.ts` (12) : 401 sans session, 403 sans permission, 404 hors périmètre, filtre étranger ignoré, périmètre expiré |
| Typecheck réussi                     | ✅   | `pnpm typecheck`                                                                                                          |
| Build du socle réussi                | ✅   | `pnpm build`                                                                                                              |

**Garde-fous métier (skill `cecaw-garde-fous-metier`)** :

- Conformes : RBAC + périmètre vérifiés côté API, 404 hors périmètre ; aucune cascade destructive ; versions, addenda, audit et rapports soumis protégés en base ; trois horodatages présents dans le schéma ; montants en Decimal, dates en `timestamptz` ; aucun nom réel de table CLOUDBANK/AUXOBANK (identifiants `CB-DEMO-…`) ; pas de secret dans le code ni dans les bundles ; JWT jamais en localStorage ; pas de mot de passe ni de cookie dans les journaux ; messages en français ; aucun KPI affiché.
- Non conformes restants : voir anomalies 2 à 4.

**Anomalies restantes** :

1. La base DEMO contient **912 lieux** au lieu d'environ 500 : elle a été remplie avant l'ajustement du seed à D-012, et `skipDuplicates` n'efface rien. Correction : `pnpm db:reset:demo` puis `pnpm db:seed`, qui demande une confirmation explicite.
2. Le rôle `cecaw_app` est propriétaire des tables (il pourrait désactiver un trigger) et `TRUNCATE` contourne les triggers de ligne. C'est acceptable en démonstration, mais il faut séparer les rôles avant toute donnée réelle (SECURITY_NOTES §3).
3. PostgreSQL écoute sur toutes les interfaces du poste (`listen_addresses = '*'`).
4. `docker-compose.yml` n'a pas été testé (Docker absent, D-001).
5. F-023 : consultation seulement ; aucun écran d'administration (étape 4/5).
6. Sauvegarde/restauration et dossiers `infrastructure/docker` et `monitoring` : reportés à l'étape 5.

**Décisions techniques** :

- Prisma 7.10.1, dernière version stable, plutôt que la 8.0 RC publiée en « latest ». Configuration via `prisma.config.ts` et adaptateur `@prisma/adapter-pg`.
- TypeScript 6.0 plutôt que 7.0, car typescript-eslint ne prend en charge que les versions inférieures à 6.1.
- PostgreSQL 19 natif (D-001). Garde par marqueur `COMMENT ON DATABASE`, qui résiste à une réinitialisation du schéma et ne peut pas être imité par une variable d'environnement.
- Session rechargée en base à chaque requête : la révocation est immédiate, au prix d'une requête supplémentaire.
- CSRF par HMAC de la famille de sessions : sans cookie supplémentaire, compatible entre ports.
- Objet hors périmètre → 404, pour ne pas révéler son existence.
- Seed sans faker : générateur à graine fixe et UUID dérivés des clés naturelles, donc idempotent et reproductible.
- Imports relatifs sans extension dans `shared` et `ui`, pour la compatibilité avec Turbopack.
- API construite avec esbuild : paquets du monorepo intégrés au bundle, dépendances npm externes.
- E2E : API sur la base de test ; PWA testée sur sa version construite (manifeste et service worker réels).

**Prochaine étape** : étape 2 (planification) : types de mission, cycle de vie, CRUD autorisé, affectations et réaffectations, missions spontanées, reports et annulations, doublons, calendrier web, missions du jour sur mobile, environ 4 000 à 5 000 missions fictives sur 6 mois dans le seed, et T01/T12 sur les missions. Calendrier : étape 1 close trois jours avant l'échéance du 30/11 ; aucun scénario du 17/12 n'est menacé à ce stade.
