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

---

## Compte rendu — Étape 2 : Module planification

**Date** : 27/11/2026 (objectif calendrier D-011 : 03/12). **Commits** : `d9f2407` → clôture de l'étape.

**Fichiers créés / modifiés** :

- `packages/shared` : `catalog/mission-types.ts`, `schemas/missions.ts`, `workflows/duplicates.ts`, `utils/dates.ts` (conversions Douala) + tests.
- `packages/database` : migration `mission_reference_sequence`, `prisma/seed/missions.ts`, `scripts/demo-check.ts` (contrôles des missions).
- `apps/api` : modules `missions` (repository, service, policy, controller, routes), `clients` (clients et prospects en lecture), `idempotency`, `lib/thresholds.ts` ; `test/missions.test.ts`.
- `apps/web` : `/planning`, `/missions`, `/missions/new`, `/missions/[id]`, `/agents`, `/clients`, `/clients/[id]`, `/prospects` ; composants (badge, sélecteurs, boîte de confirmation, pagination, états) ; menu filtré par permissions.
- `apps/mobile` : `/today`, `/missions`, `/missions/:id`, barre de navigation basse.
- `tests/e2e/specs/cross.t01-mission.spec.ts`.
- Docs : décisions D-013 (missions spontanées) et D-014 (clôture), matrice, recette, ce journal.

**Modules réalisés** :

- Catalogue des 7 types de mission ; cycle de vie D-003 appliqué côté API, avec des mises à jour conditionnées au statut lu (409 en cas de conflit).
- Création planifiée ou spontanée. Contrôles : cible dans l'agence, zone, lieu, agent affectable (actif, habilité, périmètre). Clé d'idempotence obligatoire.
- Affectation, réaffectation motivée (historique complet), acceptation, report motivé avec date facultative, reprogrammation, annulation motivée, modification avant démarrage. Chaque action est auditée.
- Alerte de doublon non bloquante avec justification (D-010).
- Calendrier : compteurs exclusifs par jour à Douala. Charge par agent.
- Seed : 4 815 missions sur 6 mois, 4 951 affectations, 23 152 changements de statut, 170 sorties spontanées, réaffectations, reports, annulations, retards et doublons volontaires.

**Commandes exécutées** (racine du monorepo, résultats observés) :

| Commande                                | Résultat                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`        | OK                                                                               |
| `pnpm lint` / `pnpm typecheck`          | 6/6 tâches OK                                                                    |
| `pnpm test`                             | 3/3 tâches OK — shared 27, database 23, api 60                                   |
| `pnpm build`                            | 4/4 tâches OK                                                                    |
| `pnpm db:migrate` (DEMO et `-- --test`) | migration `mission_reference_sequence` appliquée, puis « No pending migrations » |
| `pnpm db:seed` (DEMO, profil full)      | 4 815 missions en 8 s                                                            |
| `pnpm test:e2e`                         | 8/8 (web 3, mobile 3, transverse 2)                                              |
| `pnpm demo:check`                       | 39/39 contrôles satisfaits                                                       |

**Résultats des tests** : 118 passés / 0 échoué / 0 ignoré (110 Vitest + 8 Playwright).

**Critères d'acceptation** (§7, étape 2, et §4.5) :

| Critère                                            | État | Preuve                                                                                         |
| -------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Mission créée                                      | ✅   | `missions.test.ts` (création), E2E T01                                                         |
| Mission affectée                                   | ✅   | `missions.test.ts`, E2E T01                                                                    |
| Mission visible par l'agent                        | ✅   | E2E T01 (PWA 360 × 740), liste OWN testée                                                      |
| Mission reprogrammée                               | ✅   | `missions.test.ts` (report avec nouvelle date, puis reprogrammation)                           |
| Historique conservé                                | ✅   | `missions.test.ts` (deux affectations, motif, dates précédente et nouvelle)                    |
| Statuts cohérents                                  | ✅   | `mission.test.ts` (transitions), 409 sur transition illégale, `demo:check`                     |
| Permissions testées                                | ✅   | `missions.test.ts` : 404 interagences et non affecté, 403 agent, profil sans mission spontanée |
| Mission annulée reste consultable (§4.5)           | ✅   | `missions.test.ts`                                                                             |
| Planning affiche correctement les compteurs (§4.5) | ✅   | cohérence calendrier/liste testée, E2E planning                                                |
| Missions spontanées suivent les permissions (§4.5) | ✅   | `missions.test.ts` (D-013)                                                                     |

**Garde-fous métier** :

- Conformes : périmètre vérifié objet par objet, y compris la cible, la zone, le lieu et l'agent affecté ; « en retard » calculé, jamais stocké ; motifs obligatoires ; historique en ajout seul ; audit des actions sensibles (§5.5) ; idempotence des créations ; dates saisies converties depuis Douala et stockées en UTC ; aucun KPI affiché.
- Non conformes restants : aucun pour cette étape.

**Anomalies restantes** :

1. **Tournées (`Tour`/`TourStop`) non livrées.** Elles étaient prévues « si le temps le permet » (D-011) ; aucun scénario du 17/12 n'en dépend. Reportées en fin d'étape 4.
2. **Le seed ne contient aucune mission `IN_PROGRESS`** : une mission démarrée suppose une visite avec position GPS, livrée à l'étape 3. Les missions passées réalisées n'ont pas encore de rapport (prévu, D-012).
3. **La base DEMO contient toujours les 912 lieux** de la première version du seed (anomalie 1 de l'étape 1). Correction : `pnpm db:reset:demo` puis `pnpm db:seed`.
4. **La base de test accumule les données** des exécutions successives (les missions créées par les tests ne sont pas purgées). Il n'y a pas d'impact sur les résultats, mais les listes de test grossissent. Une purge de la base `_test` est à prévoir avant l'étape 5.
5. **Dossier parasite `C:\c\Users\…` à supprimer sur le poste.** Il a été créé par erreur lors d'une capture d'écran (chemin interprété depuis Git Bash). Il ne contient plus aucun fichier ; sa suppression a été bloquée par une protection et reste à faire manuellement.

**Décisions techniques** :

- D-013 et D-014 consignées.
- Le calendrier est catégorisé en TypeScript avec les fonctions partagées (`calendarCategory`, `isMissionLate`), et non en SQL, pour ne pas dupliquer la règle (règle 14). La période est bornée à 62 jours.
- Références : séquence PostgreSQL à partir de 500 000. Les numéros inférieurs sont réservés au seed déterministe.
- Idempotence : verrou consultatif sur (utilisateur, clé), et enregistrement de la clé dans la transaction de la création.
- Seed des missions non régénéré s'il existe déjà : changer `DEMO_ANCHOR_DATE` exige une réinitialisation.
- Le menu web est filtré par permissions pour l'affichage seulement ; l'API reste la seule protection.

**Prochaine étape** : étape 3 (exécution mobile et comptes rendus) : visites avec check-in et check-out GPS ponctuels, formulaires versionnés (§4.9), brouillons et file de synchronisation hors connexion (Dexie, Idempotency-Key, états LOCAL_SAVED → SYNCED/CONFLICT), photos en stockage privé, soumission figée, addenda, PDF, statuts GPS et temporels ; seed des visites et rapports des missions réalisées ; saisie de prospect sur le terrain (scénario 1). Calendrier : étape 2 close six jours avant l'échéance du 03/12 ; aucun scénario du 17/12 n'est menacé.

---

## Compte rendu — Étape 3 : Exécution mobile et comptes rendus

**Date** : 28/11/2026 (objectif calendrier D-011 : 08/12). **Commits** : `5b3f0b8` → clôture de l'étape.

**Fichiers créés / modifiés** :

- `packages/shared` : `forms/` (moteur, 7 formulaires v1), `workflows/coherence.ts`, `workflows/report-snapshot.ts`, `schemas/execution.ts`, client API (photos en multipart) + tests.
- `packages/database` : migrations `visit_report_uniqueness` et `prospect_reference_sequence`, `prisma/seed/reports.ts` et `images.ts`, réglages de réalisme du seed, `scripts/reset-test.ts`, `demo:check` (rapports, empreintes, photos).
- `apps/api` : modules `reports` (visites, rapports, PDF, routes d'exécution), `evidence`, `field` (prospects et lieux) ; accès de l'agent à la cible de ses missions ; limite de connexion configurable ; `test/execution.test.ts`.
- `apps/mobile` : `offline/` (base Dexie, chiffrement, file, moteur de synchronisation, déclencheurs, cache), parcours de visite, formulaire dynamique, écran Opérations en attente, création de prospect, garde de déconnexion ; tests unitaires.
- `apps/web` : `/reports`, `/reports/[id]`, `/locations` (carte), lien mission → rapport.
- `tests/e2e` : T04 hors connexion, scénario 1, rapports et lieux web.
- Docs : décisions D-015 à D-018, SECURITY_NOTES §8–9, matrice, recette, ce journal.

**Modules réalisés** :

- Visite : démarrage et fin avec position GPS **ponctuelle** (`getCurrentPosition`, jamais de suivi) ou motif d'absence ; trois horodatages distincts.
- Rapports :
  - brouillon incomplet accepté ;
  - soumission validée contre la version du formulaire attachée ;
  - instantané figé et haché SHA-256 (fonction partagée API/seed) ;
  - cohérence GPS et temporelle expliquée (7 statuts, jamais de fraude) ;
  - clôture selon D-014 ;
  - addenda chaînés, relecture (séparation des tâches), PDF journalisé.
- Photos : stockage privé, signature binaire, 5 Mo, SHA-256, lecture avec les droits du rapport, compression et suppression EXIF sur le téléphone.
- Hors connexion :
  - file chiffrée (AES-GCM, clé non extractible), ordre strict et dépendances ;
  - clé d'idempotence par opération, états LOCAL_SAVED → SYNCED/CONFLICT ;
  - « transmis » seulement après confirmation ;
  - déconnexion bloquée si opérations en attente ;
  - données réservées à l'agent connecté.
- Prospects et lieux : création sur le terrain avec position (lieu « visité »), vérification réservée à l'encadrement, historique motivé ; carte OpenStreetMap avec liste de repli.
- Seed : 3 691 visites et rapports (DEMO), 42 addenda, 305 photos fictives ; tous les cas du §6.5.

**Commandes exécutées** (racine, résultats observés) :

| Commande                         | Résultat                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` | OK                                                                                     |
| `pnpm lint` / `pnpm typecheck`   | 6/6 tâches OK                                                                          |
| `pnpm test`                      | 4/4 tâches OK — shared 44, mobile 9, database 23, api 83                               |
| `pnpm build`                     | 4/4 tâches OK                                                                          |
| `pnpm db:migrate` (DEMO et test) | 2 migrations appliquées, puis « No pending migrations »                                |
| `pnpm db:seed` (DEMO)            | 3 691 visites et rapports, 305 photos                                                  |
| `pnpm db:reset:test`             | refusé sur la base DEMO ; base de test vidée puis réensemencée                         |
| `pnpm test:e2e`                  | 12/12                                                                                  |
| `pnpm demo:check`                | tous les contrôles satisfaits, dont 3 691 empreintes re-hachées et 305 photos intègres |

**Résultats des tests** : 171 passés / 0 échoué / 0 ignoré (159 Vitest + 12 Playwright).

**Critères d'acceptation** (§7, étape 3) :

| Critère                               | État | Preuve                                                                                   |
| ------------------------------------- | ---- | ---------------------------------------------------------------------------------------- |
| Saisie sur smartphone                 | ✅   | E2E T04 et scénario 1 (viewport 360 × 740)                                               |
| GPS récupéré avec permission          | ✅   | E2E (géolocalisation simulée, « précision 12 m ») ; T02                                  |
| Absence de GPS correctement gérée     | ✅   | `execution.test.ts` (motif conservé, `GPS_UNAVAILABLE`)                                  |
| Brouillon sauvegardé                  | ✅   | brouillon local chiffré + `PATCH` ; tests unitaires et API                               |
| Coupure réseau simulée                | ✅   | E2E T04 (`setOffline`)                                                                   |
| Reprise après reconnexion             | ✅   | E2E T04 (synchronisation automatique au retour du réseau)                                |
| Synchronisation sans doublon          | ✅   | E2E T04 (1 rapport, 1 visite) ; rejeu ×3 → 1 création (unitaire) ; Idempotency-Key (API) |
| Rapport soumis non modifiable         | ✅   | T05 (API) + triggers (base)                                                              |
| Rapport consultable par la hiérarchie | ✅   | E2E web rapport (CHF-01) ; T12 sur les rapports                                          |
| Rapport PDF généré                    | ✅   | `execution.test.ts` (`%PDF`, export journalisé)                                          |

**Garde-fous métier** :

- Conformes :
  - aucun `watchPosition` (vérifié par recherche) ;
  - lieu de référence et position du téléphone distincts ;
  - distance calculée seulement sur un lieu vérifié avec une précision suffisante ;
  - statuts expliqués, sans qualification de fraude ;
  - rapport figé, addenda, empreintes vérifiables ;
  - aucun succès simulé hors connexion ;
  - promesse saisie dans le formulaire sans aucun champ d'encaissement ;
  - montants en chaîne décimale ;
  - accès objet par objet (rapports, photos, lieux, cible des missions) ;
  - audit des actions sensibles ;
  - aucun secret ni jeton stocké sur le terminal (seul l'identifiant pseudonyme du terminal est en localStorage).
- Non conformes restants : aucun pour cette étape. Les limites du stockage local sont documentées (SECURITY_NOTES §8).

**Anomalies restantes** :

1. **La base DEMO a été remplie avec la version précédente du seed** (62 % de références non vérifiées). Pour bénéficier des réglages de réalisme (environ 41 % de rapports cohérents sur place), lancer `pnpm db:reset:demo` puis `pnpm db:seed`.
2. **Aucune mission « en cours » dans la base DEMO actuelle**, car l'ancre (28/11) tombe un samedi. Au 17/12 (jeudi), le seed en générera.
3. **La promesse saisie dans le formulaire de recouvrement ne crée pas encore d'enregistrement `PaymentPromise`** : c'est l'étape 4 (F-019).
4. **Le logo officiel déposé dans `apps/web/public/branding/logo.svg` a été inclus par erreur dans le commit `5b3f0b8`**, dont le libellé concerne l'API. Son contenu et son emplacement sont corrects. Il a été copié pour la PWA.
5. Les tournées ne sont toujours pas livrées (prévu en fin d'étape 4).
6. Le dossier vide `C:\c` reste à supprimer à la main (étape 2).

**Décisions techniques** :

- D-015 à D-018 consignées.
- L'instantané du rapport et la sérialisation canonique sont centralisés dans `packages/shared`, pour qu'une empreinte calculée par le seed soit vérifiable par l'API.
- Un rapport et une visite uniques par mission (contraintes en base) : défense en profondeur en plus de l'idempotence.
- Ordre de la file strictement croissant. Un tirage aléatoire pouvait inverser deux actions dans la même milliseconde (défaut trouvé par un test intermittent, corrigé).
- L'agent lit la cible des missions qui lui sont affectées : correction d'un défaut d'usage constaté sur capture d'écran.
- Limite de connexion configurable ; relevée uniquement pour l'API des tests E2E.

**Prochaine étape** : étape 4 (vérification, actions et tableaux de bord) :

- contre-vérifications indépendantes et comparaison des constats ;
- actions et échéances ;
- promesses de paiement (D-002) ;
- suivi des débiteurs, en distinguant tentative et contact ;
- les 10 KPI, et notamment le jeu de recouvrement 120 / 75 / 48 / 45 ;
- tableaux de bord Direction et Recouvrement ;
- exports filtrés par périmètre ;
- tournées.

Calendrier : étape 3 close dix jours avant l'échéance du 08/12 ; aucun scénario du 17/12 n'est menacé.

## Compte rendu — Étape 4 : Vérification, actions et tableaux de bord

Clôture le 01/12/2026, sept jours avant l'échéance du 08/12. Lots 4.1 à 4.6 (commits `fad2fb4` à `2cd7870`) ; validation (lot 4.7).

**Fichiers créés / modifiés** : 131 fichiers depuis le début de l'étape (15 659 lignes ajoutées, 248 supprimées). Principaux :

- `packages/shared` : règles de contre-vérification et de comparaison des constats, cycle de vie des actions, promesses (D-002), couverture des débiteurs, définitions et calcul des KPI, permissions `export:create`, schémas Zod ;
- `packages/database` : 3 migrations (`counter_verification_qualification`, `follow_up_actions`, `payment_promises`), seed (contre-vérifications, actions, jeu de recouvrement, promesses), `demo:check` étendu ;
- `apps/api/src/modules` : `verifications`, `actions`, `notifications`, `recovery`, `dashboards` (KPI, Direction, comparatif, Recouvrement), `exports` ;
- `apps/web/src/features` : `verifications`, `actions`, `recovery`, `dashboards` (indicateurs, Direction, Recouvrement), page Exports ;
- `apps/mobile/src` : contre-vérification et actions hors connexion ;
- `tests/e2e/specs` : `cross.t06-counter-verification`, `cross.t07-actions`, `web.recovery`, `web.kpis`, `web.dashboards`, `web.exports` ;
- `docs/business/DECISIONS.md` (D-024 à D-027), `TRACEABILITY_MATRIX.md`, `RECETTE_MVP.md`.

**Modules réalisés** :

- Contre-vérification indépendante sur la PWA (D-022, D-024) : contrôleur habilité et distinct de l'agent, constat initial masqué, comparaison champ par champ, écarts, gravité fixée par l'encadrement, rapport initial inchangé.
- Actions de suivi (D-025) : création depuis un rapport ou un écart, échéances, statut « échue » déduit à la lecture, relances, escalades, vérification par l'encadrement uniquement, réalisation hors connexion ; notifications internes sans donnée personnelle.
- Recouvrement (D-026) : promesses jamais assimilées à un paiement (`PENDING_VERIFICATION` sans rapprochement), couverture des débiteurs en distinct sur un snapshot, tentative comptée dans A et non dans C.
- K01 à K10 calculés en SQL depuis la base (D-027), états « NON CALCULABLE » et « DONNÉES NON DISPONIBLES ».
- Tableaux de bord Direction et Recouvrement, comparatif des agences, vues par agent, filtres de période.
- Exports CSV et PDF (planning, actions échues, résultats par agence, débiteurs), filtrés par périmètre, avec les mentions du §4.32 et journalisés (`EXPORT_GENERATED`).

**Commandes exécutées** (racine, le 01/12/2026, résultats observés) :

| Commande                         | Résultat                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` | OK                                                                              |
| `pnpm lint` / `pnpm typecheck`   | 6/6 tâches OK                                                                   |
| `pnpm test --force`              | 4/4 tâches OK — shared 68, mobile 11, database 23, api 146                      |
| `pnpm build`                     | 4/4 tâches OK                                                                   |
| `pnpm db:migrate` (DEMO)         | 8 migrations, « No pending migrations »                                         |
| `pnpm test:e2e`                  | 19/19 (1,2 min)                                                                 |
| `pnpm demo:check`                | tous les contrôles satisfaits (3 919 empreintes vérifiées, 290 photos intègres) |

PostgreSQL local sur le port 5432 (Docker absent du poste, comme aux étapes précédentes).

**Résultats des tests** : 267 passés / 0 échoué / 0 ignoré (248 Vitest + 19 Playwright).

**Critères d'acceptation** (§7, étape 4) :

| Critère                            | État | Preuve                                                                                                                 |
| ---------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------- |
| Contre-visite indépendante         | ✅   | `verifications.test.ts` (auto-contrôle refusé, contrôleur habilité) ; E2E T06 ; `demo:check` « aucun auto-contrôle »   |
| Rapport initial conservé           | ✅   | `verifications.test.ts` (rapport inchangé, empreinte re-vérifiée) ; triggers (`database.test.ts`)                      |
| Écarts visibles                    | ✅   | `verifications.test.ts` (écarts calculés) ; E2E T06 (comparaison affichée sur le web)                                  |
| Action créée                       | ✅   | `actions.test.ts` (création idempotente, depuis un rapport ou un écart) ; E2E T07                                      |
| Action échue visible               | ✅   | `actions.test.ts` (« échue » déduite) ; export « actions échues » (`exports.test.ts`) ; `demo:check` (312 échues)      |
| Promesse sans paiement non validée | ✅   | `recovery.test.ts` (« À VÉRIFIER » sans vérification, auteur et superviseur ne peuvent pas la vérifier) ; E2E recovery |
| Débiteur compté une seule fois     | ✅   | `recovery.test.ts` (deux crédits, visites multiples, nouvelle visite sans effet) ; `demo:check` (20 multi-crédits)     |
| KPI recalculés depuis la base      | ✅   | `kpis.test.ts` (K01–K10 en SQL, états non calculables) ; `demo:check` : 120 / 75 / 48 / 45 → 62,5 % / 40 % / 45        |
| Filtrage par agence                | ✅   | `kpis.test.ts`, `dashboards.test.ts` (périmètre, somme des agences = total), T12                                       |
| Export conforme aux permissions    | ✅   | `exports.test.ts` (contenu limité à l'agence, agence hors périmètre et profil sans export refusés) ; E2E exports       |

Jeu pédagogique de recouvrement : 120 éligibles, 75 avec action (62,5 %), 48 contactés (40 %), 45 sans action, recalculés par `demo:check` sur la base DEMO et par `recovery.test.ts` sur un jeu neuf. Le scénario 4 (visite d'un débiteur déjà couvert sans changer les chiffres, D-023) est couvert par `recovery.test.ts`.

**Garde-fous métier** :

- Conformes :
  - GPS ponctuel uniquement (la seule occurrence de `watchPosition` est le commentaire qui l'interdit) ;
  - aucune qualification de fraude ;
  - aucune suppression en cascade dans le schéma ;
  - constat initial jamais écrasé, pas d'auto-contrôle ;
  - promesse distincte du paiement ;
  - débiteurs en distinct sur un snapshot ;
  - KPI sans 0 de remplacement : le `?? 0` des services ne porte que sur les résultats de `COUNT` ; un dénominateur nul donne « NON CALCULABLE » et une source absente « DONNÉES NON DISPONIBLES » (testés) ;
  - périmètre d'agence appliqué aux agrégats et exports ;
  - exports journalisés.
- Non conformes restants : aucun.

**Recette** : T06, T07, T08, T09 et T12 sont PASSED. T10 (recherche) et T11 (import) restent NOT_STARTED : ils sont reportés à l'étape 5 (D-023).

**Anomalies restantes** :

1. **Les chiffres de démonstration dépendent de la date du seed** (D-007) : la période de 30 jours glisse. La base DEMO actuelle est juste au 01/12, mais les actions du jeu de recouvrement sortiront progressivement de la fenêtre. Il faudra relancer `pnpm db:reset:demo` puis `pnpm db:seed` (avec accord explicite) la veille ou le matin du 17/12, ou fixer `DEMO_ANCHOR_DATE`. Point à intégrer à la répétition (`cecaw-repetition-demo`).
2. Pendant l'E2E, l'API émet un avertissement `pg` de dépréciation (« client.query() when the client is already executing a query »). Il est sans effet aujourd'hui, mais il faudra le traiter avant une montée vers `pg@9`.
3. Les tournées ne sont pas livrées et sont reportées (D-023).
4. Recherche transversale (F-021) et import des référentiels (F-024) : reportés à l'étape 5 (D-023). F-023 (écran d'administration) est toujours IN_PROGRESS.
5. Le dossier vide `C:\c` reste à supprimer à la main.

**Décisions techniques** :

- D-024 à D-027 consignées et validées.
- Statuts « échue » et alertes calculés à la lecture (D-021), jamais stockés.
- `createPrismaClient` force `TimeZone=UTC` : sans cela, les bornes de période des requêtes SQL brutes étaient décalées d'une heure (commit `7b62e53`).
- Une contre-visite ne compte jamais dans les populations A et C (D-019, commit `5cdd642`).

**Prochaine étape** : étape 5 (seed, tests, recette et livraison) :

- recherche transversale (F-021, T10) et import contrôlé (F-024, T11) ;
- tournées si le calendrier le permet ;
- optimisation Android et petite résolution ;
- documentation de déploiement, guide utilisateur et guide DBA ;
- script de démonstration et répétition, avec réinitialisation de la base DEMO proche du 17/12 ;
- rapport final de livraison.

Calendrier : aucun des scénarios du 17/12 n'est menacé.

## Complément du 01/12/2026 — Administration et deux Kanban (D-033)

Demande utilisateur : regrouper les configurations et le suivi du projet dans Administration ; fournir aussi un Kanban des missions terrain. Ce complément ne constitue pas la clôture globale de l’étape 5.

**Livré** : menu Administration, accès utilisateurs/imports/audit selon les droits ; sept seuils métier modifiables et audités ; Kanban des missions par statut et périmètre, avec pagination par colonne ; Kanban de réalisation du projet avec création, description, responsable libre, priorité, échéance, changement de statut motivé, persistance PostgreSQL, idempotence et révision contre les écrasements concurrents. Navigation disponible sur petit écran.

**Principaux fichiers** : `api/modules/administration/*`, `shared/schemas/administration.ts`, `web/app/(app)/admin/{page,layout}.tsx`, `admin/configurations`, `admin/project`, `missions/kanban`, `ProjectTask` et migration `20261203100000_administration_project_tasks`.

**Validation observée** :

- Installation : correction d’un verrou pnpm contenant deux documents YAML concaténés ; installation puis `pnpm install --frozen-lockfile --ignore-scripts` réussies.
- `pnpm typecheck`, `pnpm lint`, `pnpm build` : réussis.
- `pnpm exec turbo run test --env-mode=loose` : 295 tests réussis (81 shared, 23 database, 12 mobile, 179 API). Le mode loose transmet les variables temporaires en l’absence de `.env` ; aucun secret n’est inscrit dans le dépôt.
- Tests ciblés après ajustements : `administration.test.ts` côté API (4) et contrats shared (4), réussis.
- `pnpm --filter @cecaw/e2e exec playwright test --project=web --no-deps web.administration.spec.ts web.admin.spec.ts` : 3 tests réussis. Configuration sauvegardée puis rechargée, tâche créée/déplacée et conservée après rechargement, navigation à 375 pixels sans débordement de page, accès terrain et administration séparés, non-régression des comptes et audit.
- Capture du Kanban projet inspectée visuellement dans les résultats Playwright.
- Dix migrations appliquées avec succès sur une nouvelle instance PostgreSQL temporaire (port 55436) et une base portant le marqueur TEST. Les bases existantes ne sont pas modifiées.

**Défauts corrigés pendant validation** : les valeurs par défaut d’un schéma PATCH effaçaient l’échéance lors d’un déplacement ; le sélecteur de statut n’avait pas un libellé accessible exact ; le formulaire de rejeu après échec réseau relisait des champs désactivés. Tests et parcours corrigés puis rejoués.

**Garde-fous** : droits et CSRF côté API ; missions toujours filtrées par périmètre ; nouvelle ressource projet explicitement globale et réservée aux administrateurs ; écritures métier et audit atomiques ; aucun accès ajouté aux rapports pour ADMIN_IT ; aucune modification du GPS, des paiements ou des instantanés soumis ; aucun secret ni `.env` ajouté.

**Activation** : appliquer `pnpm db:migrate` sur l’installation cible avec son `.env`, puis redémarrer l’API et le web. Changement local, non publié et non déployé. F-023 reste partiel : gestion complète des agences, types de mission et formulaires à réaliser. Les tâches du projet ne sont pas préremplies avec des états supposés.

## Correctifs du 01/12/2026 — Deux lieux prospect et synchronisation automatique (D-034)

**Livré** : activité et domicile dans une même création de prospect, adresses et coordonnées indépendantes, format historique compatible, validation et transaction côté API. Formulaire réservé aux profils autorisés, agence OWN contrôlée. Plus de bouton principal « Synchroniser maintenant » : envoi après saisie et aux reprises réseau/focus/visibilité, intervalle de 15 s avec backoff, plus Background Sync sur les navigateurs compatibles.

**Correctif technique** : la génération WebCrypto pendant la transaction de création de clé pouvait provoquer `PrematureCommitError`. Elle est désormais effectuée avant la transaction ; une seconde lecture transactionnelle protège contre la création concurrente par une page et un worker. Aucune clé existante ni file en attente n’est supprimée.

**Validation** :

- `pnpm test` : 301 tests réussis (81 shared, 23 database, 17 mobile, 180 API).
- Typecheck et lint du monorepo réussis ; derniers ajustements mobiles revérifiés.
- Construction de la PWA avec le service worker personnalisé réussie, également effectuée par la recette navigateur.
- API `execution.test.ts` : 23 tests réussis, dont la double localisation, les historiques, le rejeu et le refus d’une adresse invalide sans création partielle.
- `runtime.test.ts` : cinq tests (hors réseau et reprise, refus autre compte, verrou commun, rejeu après panne, déclencheurs automatiques).
- Recette isolée sur 3101/4100, base TEST : double lieu et envoi automatique sans clic ; worker sans JavaScript de page actif ; compte transverse refusé ; non-régression rapport terrain hors connexion et ancien scénario prospect. Les tests historiques ont été adaptés aux groupes de champs et au champ texte Activité, maintenant distinct du choix de lieu.
- L’application locale 3001 a été inspectée avec AGT-001 : les deux groupes sont visibles, le worker de développement est actif, aucune erreur de page. Aucun prospect ajouté dans la base DEMO par ce contrôle visuel.

**Garde-fous** : GPS ponctuel pour chaque lieu, aucun suivi de fond ; pas d’auto-vérification du lieu ; clé d’idempotence conservée ; droits interagences maintenus ; file chiffrée et propriétaire comparé à la session avant envoi ; cache HTTP limité au shell ; aucun succès avant confirmation serveur, y compris pendant le chargement initial de l’écran Synchro. Aucun schéma bancaire inventé ni écriture externe.

**Limites** : aucune PWA ne peut garantir l’exécution après un arrêt forcé du navigateur ou du téléphone. Le service worker dépend des API prises en charge et d’une session valide ; la reconnexion est nécessaire après expiration. Les tests CDP prouvent le traitement worker indépendant de la page, pas la politique de réveil d’un téléphone physique.

La démonstration locale reste démarrée, les données saisies dans la base DEMO ne sont pas réinitialisées.

## 01/12/2026 — D-035 : accueil terrain, clients/prêts et habilitations

Livré : accueil mobile à boutons carrés et pictogrammes ; recherche clients par nom/code/téléphone sur mobile et web ; consultation paginée des dossiers de prêts, références de garanties/cautions et dates de situation ; formulaire multi-lieux pour client, garantie et caution avec GPS indépendant ; opération atomique et idempotente, file mobile chiffrée et synchronisation automatique. Migration explicite des permissions AGENT_TERRAIN vers le périmètre agence pour les consultations et la création de lieux.

Administration : recherche utilisateurs enrichie, coordonnées et réinitialisation du mot de passe avec révocation des sessions ; matrice des profils existants, plafonds métier, refus sur son propre profil, motif et révision ; Kanban projet avec module, plateformes, étiquettes, indicateurs filtrés et vue par module.

Validation finale :

- `pnpm test` : 306 tests réussis (81 shared, 23 database, 17 mobile, 185 API). Les tests de seed repartent exclusivement d’une base TEST neuve ; le contrôle d’agence des lieux inclut désormais garanties et cautions.
- `pnpm typecheck` et `pnpm lint` : réussis. Cache Next des recettes isolé et exclu du lint.
- Recette Playwright isolée `playwright.prospect-sync.config.ts` : 10 tests réussis sur les ports 3100/3101/4100. Recherche client, montants décimaux, multi-lieux, reprise hors ligne, worker sans JavaScript de page actif, matrice avec sauvegarde/rechargement/restauration, filtrage Kanban et progression réelle, modification des coordonnées et réinitialisation du mot de passe.
- API : refus interagences, rollback des lots incohérents, rejeu sans doublon, retrait des droits de création et lecture des lieux effectif immédiatement, conflit de révision et dépassement de plafond refusés, secret provisoire absent du journal.
- Vérification visuelle sur les applications DEMO existantes : accueil mobile 3001 et Kanban web 3000 accessibles, aucune erreur JavaScript détectée. Aucune donnée métier créée par ce contrôle dans DEMO ; les migrations ont été appliquées sans réinitialisation de DEMO.

Limites : création de profils personnalisés non livrée (neuf profils applicatifs existants) ; les prêts montrent les champs actuellement disponibles dans le modèle de référence, pas un dossier bancaire complet ni un encours en temps réel. Le Kanban reste alimenté par des tâches explicitement enregistrées et ne certifie pas l’exécution du prompt Claude. Les restrictions système de Background Sync indiquées en D-034 restent applicables.

## 01/12/2026 — D-036 : matrice du profil Administrateur IT

Correction de l’impasse où le seul profil habilité à gérer les rôles ne pouvait pas modifier sa propre matrice. ADMIN_IT est désormais modifiable avec conservation obligatoire de cinq droits essentiels d’administration ; le plafond métier et les restrictions sur les rapports restent inchangés. L’interface verrouille et identifie ces droits, y compris lors de Tout décocher. Les autres profils détenus restent protégés.

Vérifications : 5 tests API field-workspace réussis (modification et restauration IT, refus de retrait des droits essentiels, refus sans habilitation, révision/audit existants) ; typecheck et lint du monorepo réussis ; parcours navigateur de matrice réussi (sauvegarde IT, rechargement et restauration, case essentielle verrouillée). Vérification locale DEMO de la matrice, sans enregistrement de changement de permissions.

## 01/12/2026 — D-037 : habilitations IT pour formation et assistance

ADMIN_IT reçoit les habilitations de tous les profils, avec équivalents AGENCY pour les opérations OWN dans ses agences attribuées (84 permissions). Migration additive `20261205100000_admin_it_all_profiles` appliquée avec succès sur DEMO et TEST, sans réinitialisation DEMO. Les comptes IT sont inclus dans le filtre des profils exécutants de la vue de charge lorsqu’ils ont une agence de rattachement. Les contrôles d’affectation et d’intégrité métier restent inchangés.

Vérifications : suite complète `pnpm test`, 307 tests réussis (81 shared, 23 database, 17 mobile, 186 API) ; typecheck et lint réussis. Le test API vérifie l’union des permissions, l’accès aux modules métier et le refus des clients/prêts après retrait d’une agence du périmètre IT. Les attentes historiques refusant les consultations IT ont été remplacées selon D-037. Deux parcours navigateur ciblés réussis : matrice IT modifiable avec droits essentiels conservés ; accès aux menus métier web, habilitations rapports/configurations et raccourcis terrain mobile avec formulaire prospect utilisable. Connexions web/mobile isolées dans la recette pour éviter la redirection d’une session déjà ouverte. Contrôle local DEMO réussi des menus et droits IT, sans création de données métier.

## 02/12/2026 — D-039 lots A et D, correctif D-040

Retours de recette du 02/12 ; plan validé (ordre A → D → C → E → F, lot B reporté).

- **Lot A — habilitations** : la matrice de chaque profil présente les permissions du catalogue ; toute permission existante est attribuable, avec motif, révision et audit. Badge « Hors profil de référence ». Droits essentiels d’ADMIN_IT inchangés ; aucune permission GLOBAL sur une ressource d’agence dans le catalogue, les contrôles par agence restent donc la borne.
- **Lot D — modèles d’import** : carte « Modèles de chargement » sur `/imports` : modèle CSV (BOM UTF-8, « ; ») et JSON par entité, générés depuis le contrat partagé, ligne d’exemple fictive en DEMO, dictionnaire des colonnes.
- **D-040** : six échecs des tests de couverture (K06 = 73 au lieu de 75) dus à `DEMO_ANCHOR_DATE` hérité par le seed de TEST ; bases de test désormais ancrées au jour réel. Base DEMO conforme (`demo:check` : 75 / 48 / 45).

**Résultats des tests** : 323 Vitest réussis (95 shared, 23 database, 17 mobile, 189 API) ; 12 Playwright réussis (`field-workspace.spec.ts`, `web.imports.spec.ts`) sur la configuration isolée 3100/3101/4100, sans arrêter la démonstration locale. Typecheck et lint réussis.

**Restant** : lots C (tableau croisé des indicateurs), E (terminaux sur le terrain), F (paramétrage) ; lot B reporté.

## 02/12/2026 — D-041 lot C : tableau croisé des indicateurs

- Bascule « Fiches / Tableau croisé » sur `/dashboard/kpis` ; lignes par agence, agent, domaine, type de mission, semaine ou mois ; colonnes K01–K10 masquables sans nouveau calcul ; valeur puis numérateur / dénominateur ; ligne « Total (recalculé) » ; export CSV journalisé.
- Le total est le KPI global, jamais une somme : sur la base de test, 62,5 % (75/120), 40 % (48/120) et 45, identiques par agence et par agent. K06–K08 « Non ventilable » par agent, domaine et type de mission. Aucune couleur de performance (aucun seuil homologué).
- Vérification visuelle (captures Playwright 1440 px) : correction d’une première version où les mentions longues élargissaient les colonnes et où masquer une colonne relançait le calcul.

**Résultats des tests** : 338 Vitest réussis (103 shared, 23 database, 17 mobile, 195 API) en 183 s ; Playwright `web.kpi-pivot.spec.ts` réussi sur la configuration isolée. Typecheck et lint réussis.

## 02/12/2026 — D-041 lot G : garanties et cautions déclarées et importées

- Fiche crédit (web et mobile) : boutons « + » sur Garanties et Cautions selon `guarantee:create:AGENCY` (agent terrain, superviseur, chef d’agence, administrateur IT). Formulaire partagé `ui/guarantee-form.tsx` validé par les schémas de l’API.
- Mobile : file chiffrée (`GUARANTEE_CREATE`, `GUARANTOR_CREATE`), GPS ponctuel à la demande, suivi sur l’écran Synchro ; aucune confirmation avant la réponse du serveur. Web : saisie au bureau sans GPS.
- Les éléments déclarés portent `sourceSystem = CECAW360`, une référence lisible `CECAW-GA|CA-AAAA-000001`, trois horodatages, l’auteur et la mention « Déclarée sur le terrain, non rapprochée du système bancaire » ; jamais fusionnés avec les références importées.
- Import : entités `GUARANTEE` et `GUARANTOR` rattachées à un crédit déjà importé, mise à jour sur la clé source, rejets `UNKNOWN_LOAN`, `LOAN_CHANGED`, `UNKNOWN_OWNER`, `STALE_DATA` ; modèles de chargement générés automatiquement.
- Migrations additives `20261206100000_field_guarantees` et `20261206110000_field_guarantee_references` appliquées aux bases TEST et DEMO (aucune suppression ni réinitialisation) ; `demo:check` inchangé.
- Vérification visuelle : la première référence générée (UUID) était illisible pour un agent, remplacée par une numérotation séquentielle.

**Résultats des tests** : 353 Vitest réussis (111 shared, 23 database, 19 mobile, 200 API) ; Playwright `field-workspace.spec.ts` 11/11 sur la configuration isolée, dont la caution saisie hors connexion puis confirmée au retour du réseau. Typecheck et lint réussis.

**Restant** : lots E (terminaux sur le terrain) et F (paramétrage) ; lot B reporté.

## 02/12/2026 — Lots E, F et B : carte terrain, paramètres et créations web

**Lot E** : `/field-map`, dernières positions par agent et terminal, ancienneté paramétrable, sélection d’agent indépendante de la fenêtre récente, journée ou période inclusive en heure de Douala. Parcours reconstitué par segments à vol d’oiseau et relevés numérotés ; aucune collecte continue ni route réelle supposée entre deux relevés. Source, précision, heure terminal et réception serveur consultables, repli tabulaire. Une photo ne permet pas d’inférer un terminal ; aucune inscription d’appareil choisie par défaut faute de correspondance. Les visites avec GPS de sortie ne sont pas comptées comme visites sans position. Lecture bornée aux agences autorisées et auditée.

**Lot F** : inventaire `docs/business/PARAMETRES_METIER.md`, dix paramètres numériques globaux. Ajout de la période d’analyse par défaut et de la fenêtre des dernières positions. Les KPI, le recouvrement, les exports et les valeurs proposées dans les formulaires utilisent les réglages effectifs. Révision monotone, motif, validation des bornes et audit ; refus d’une révision périmée même après retour à l’ancienne valeur. Migrations additives préservant les réglages et rapports existants.

**Lot B** : création web d’agents (profil terrain présélectionné, agence et périmètre), de prospects avec deux lieux et GPS facultatifs, et d’agences dans une région active. Fiche prospect consultable après création. Permission globale dédiée à la création d’agence, sans lecture globale implicite ; attribution du nouveau périmètre au seul créateur, audité. CSRF, idempotence, code unique et validations existantes conservés. Le formulaire de compte limite et normalise le matricule conformément au contrat.

**Vérifications** :

- `pnpm test` : 366 tests réussis (116 shared, 23 database, 19 mobile, 208 API). Dernier contrôle ciblé field-positions : 5 tests réussis après précision de l’attribution des terminaux.
- Typecheck et lint réussis ; contrôle final de la fiche prospect après correction des libellés de statut.
- Playwright `playwright.bef.config.ts` : 7 parcours réussis, couvrant la carte/parcours, refus agent non habilité, paramétrage effectif, création agence puis agent, prospect à deux lieux et non-régression configuration/projet/missions.
- Recette isolée sur TEST et 3100/3101/4100, sans arrêter les applications locales. Les premiers essais ont corrigé la fiche prospect manquante, l’étiquetage de la région et les données/tailles d’écran des scénarios.
- Vérification locale DEMO des cinq points d’entrée : carte et parcours sur sept jours, dix paramètres, formulaires d’agence, d’agent et de prospect ; aucune erreur JavaScript détectée, aucune création de donnée métier et aucun changement de configuration pendant ce contrôle. Captures inspectées de la carte et du formulaire d’agence.
- Migrations `20261207100000_field_positions`, `20261208100000_business_settings_revision`, `20261208110000_create_agencies_global` appliquées à DEMO et TEST sans réinitialiser DEMO.

Les limites de carte (31 jours, 2 000 relevés) sont signalées ; le fond OpenStreetMap exige une connexion et les relevés restent lisibles si les tuiles ne sont pas disponibles. Aucun enregistrement continu des déplacements n’a été ajouté. Les autres référentiels hors de ces lots restent au périmètre documenté.

## 02/12/2026 — Attributs d’extension et hydratation de la racine web

Avertissement reproduit sur la connexion et `/field-map` en injectant `data-lt-installed` et `suppresshydrationwarning` avant React, comme dans le signalement utilisateur. Le layout n’ajoute lui-même aucun de ces attributs DOM.

Correction ciblée : propriété React `suppressHydrationWarning` sur `<html>` uniquement, pour tolérer les attributs de racine ajoutés par une extension. Aucune suppression sur les composants enfants ni modification des données ou du rendu métier.

Vérifications : reproduction locale passée de deux avertissements à zéro avec la même injection ; aucune erreur JavaScript. Test Playwright de non-régression réussi : injection avant hydratation, connexion, chargement direct de la carte et changement effectif de sa fenêtre de recherche. Typecheck et lint web réussis. Les vérifications locales ne créent pas de données métier.

## 02/12/2026 — D-045 : bulle d’aide par page, web et mobile

Livré : bulle Aide, fenêtre à contenu défilant, guide courant, recherche sans accents, chemin d’accès, orientations et points à retenir, puis pages liées en bas. Catalogue de 42 guides couvrant les pages livrées et leurs fiches/formulaires. Navigation SPA, filtrage des guides et liens selon les habilitations et la plateforme, aide de connexion séparée du catalogue authentifié. Recherche entièrement locale, aucun ajout d’API, de permission ou de donnée métier.

Accessibilité : titre et résumé de dialogue, focus initial sans ouverture forcée du clavier mobile, boucle Tab/Shift+Tab, Échap/croix/fond, retour au déclencheur et conservation des données non enregistrées. Le premier passage navigateur a identifié la sortie de focus en fin de tabulation ; la boucle explicite a été ajoutée et validée. La bulle mobile reste au-dessus du menu, fenêtre vérifiée jusqu’à 320 px.

Vérifications :

- Six nouveaux tests de catalogue réussis : toutes les routes web/mobiles, priorité des créations et du suivi, accents, guides publics/privés, permissions combinées, droit global dédié et liens internes valides.
- Packages complets : 122 tests shared et 19 tests mobile réussis.
- Playwright `playwright.help.config.ts` : huit tests réussis (cinq parcours d’aide et trois de carte, dont la non-régression d’hydratation avec attributs d’extension). Recherche et liens, contexte après navigation, conservation de formulaire, focus, connexion et aide mobile hors ligne.
- Typecheck et lint du monorepo réussis après la correction du focus.
- Contrôle local sur 3000 et 3001 : aide de la carte, lien vers Configurations, aide de l’accueil mobile, recherche de prospect et consultation hors réseau ; aucune erreur JavaScript et aucune donnée métier créée. Captures initiales et pages liées inspectées sur ordinateur et mobile.

Les champs de recherche de l’aide ne recherchent pas les données des clients. Les pages liées sont des points d’entrée réels et autorisés ; les guides des fiches à identifiant utilisent leur liste d’accès. La fermeture de l’aide conserve la page ; une navigation vers une autre page suit le comportement habituel de l’application.
