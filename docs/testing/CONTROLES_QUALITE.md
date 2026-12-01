# Contrôles de qualité — étape 5 (lot 5.5)

Contrôles réalisés le **01/12/2026** sur le poste de développement (Windows 11, PostgreSQL local,
Node.js 24). Ils couvrent les points 15 à 19 de l'étape 5 (§7) : sécurité réalisable, écrans Android,
petite résolution, performances élémentaires, erreurs bloquantes. Ces mesures locales ne valent pas
garantie de disponibilité en production (§5.7).

## 1. Performances élémentaires de l'API (base DEMO)

Volume : 4 971 missions, 3 919 rapports, 2 705 actions, 6 snapshots de débiteurs, 42 comptes.
API démarrée seule sur la base DEMO, en lecture uniquement ; 5 appels successifs par route, durée
mesurée côté client (réseau local), réponse complète reçue.

| Compte    | Route                                      | Médiane | Max    | Taille |
| --------- | ------------------------------------------ | ------- | ------ | ------ |
| `DG-01`   | `/dashboard/overview`                      | 151 ms  | 390 ms | 11 Ko  |
| `DG-01`   | `/dashboard/kpis` (K01 à K10)              | 51 ms   | 58 ms  | 9 Ko   |
| `DG-01`   | `/dashboard/recovery`                      | 60 ms   | 69 ms  | 9 Ko   |
| `DG-01`   | `/dashboard/agencies`                      | 119 ms  | 316 ms | 31 Ko  |
| `DG-01`   | `/recovery/coverage`                       | 20 ms   | 26 ms  | 3 Ko   |
| `DG-01`   | `/missions?pageSize=25`                    | 21 ms   | 40 ms  | 18 Ko  |
| `DG-01`   | `/missions?late=true&pageSize=25`          | 17 ms   | 20 ms  | 18 Ko  |
| `DG-01`   | `/reports?pageSize=25`                     | 25 ms   | 31 ms  | 10 Ko  |
| `DG-01`   | `/actions?pageSize=25`                     | 17 ms   | 31 ms  | 18 Ko  |
| `DG-01`   | `/search?q=MIS`                            | 33 ms   | 79 ms  | 4 Ko   |
| `CTL-01`  | `/recovery/debtors?pageSize=50`            | 30 ms   | 219 ms | 37 Ko  |
| `CTL-01`  | `/recovery/promises?pageSize=25`           | 14 ms   | 22 ms  | 19 Ko  |
| `CTL-01`  | `/audit/events?pageSize=50`                | 12 ms   | 17 ms  | 3 Ko   |
| `CHF-01`  | `/missions?pageSize=25`                    | 17 ms   | 19 ms  | 18 Ko  |
| `CHF-01`  | `/dashboard/overview`                      | 83 ms   | 93 ms  | 9 Ko   |
| `AGT-001` | `/missions?pageSize=50`                    | 18 ms   | 23 ms  | 37 Ko  |
| `AGT-001` | `/actions?mine=true&open=true&pageSize=50` | 20 ms   | 21 ms  | 13 Ko  |

**Conclusion** : toutes les routes répondent en moins de 400 ms, très en deçà de l'objectif de 3 s
par écran. Le premier appel du tableau de bord consolidé est le plus lent (390 ms).

**Limite** : la vérification de la chaîne d'audit (`/audit/integrity`) recharge tous les événements en
mémoire. Instantanée sur la base DEMO (10 événements), elle devra être traitée par lots avant une
exploitation sur plusieurs années.

## 2. Écrans Android et petite résolution

- Test automatisé `tests/e2e/specs/mobile.small-screens.spec.ts`, en **320 × 568** et **360 × 640**
  (tactile, densité 2) : connexion, « Aujourd'hui », missions, actions, nouveau prospect,
  synchronisation, fiche mission et **formulaire de visite en cours**.
- Résultat : **aucun débordement horizontal**, et aucun bouton, champ ou lien de navigation de moins de
  40 px de haut. Le champ photo est masqué à dessein : son libellé « Ajouter une photo » sert de cible.
- Les autres tests mobiles et le scénario du 17/12 tournent en 360 × 740.
- **Non vérifié** : un téléphone Android réel (Chrome Android). À faire lors de la répétition, sur
  le téléphone de démonstration.

### Poids de la PWA

| Fichier        | Taille  | Compressé (gzip) |
| -------------- | ------- | ---------------- |
| JavaScript     | 661 Ko  | 204 Ko           |
| CSS            | 15 Ko   | 4 Ko             |
| Pré-cache (SW) | 676 Kio | —                |

Le service worker télécharge l'application entière une fois, à l'installation, pour qu'elle
fonctionne hors connexion. La découper en plusieurs fichiers ne réduirait donc pas le volume
téléchargé. Les dépendances sont limitées (React, routeur, TanStack Query, React Hook Form, Zod, Dexie),
sans bibliothèque de carte ni de graphique. L'avertissement de Vite sur la taille du fichier est
connu et accepté.

## 3. Sécurité

### 3.1. Contrôles automatisés

| Contrôle                                                                                    | Résultat | Preuve                                   |
| ------------------------------------------------------------------------------------------- | -------- | ---------------------------------------- |
| En-têtes HTTP de l'API (nosniff, frame, HSTS, pas de `x-powered-by`)                        | ✅       | `apps/api/test/security-headers.test.ts` |
| Cookies de session `HttpOnly`, `SameSite=Strict`, jeton de renouvellement limité à sa route | ✅       | idem                                     |
| Aucune valeur de jeton de session dans le corps des réponses                                | ✅       | idem                                     |
| CORS limité aux origines web et mobile                                                      | ✅       | idem                                     |
| Erreurs sans pile technique ni requête SQL                                                  | ✅       | idem                                     |
| Limitation des tentatives de connexion                                                      | ✅       | `rate-limit.test.ts`                     |
| Jeton révoqué, session révoquée à la désactivation                                          | ✅       | `auth.test.ts`, `user-admin.test.ts`     |
| CSRF sur les requêtes d'écriture                                                            | ✅       | `auth.test.ts`                           |
| Accès interagences (listes, objets, agrégats, exports, recherche, imports, audit)           | ✅       | T12 et tests des modules                 |
| Journaux techniques sans texte recherché ni filtre nominatif                                | ✅       | `search.test.ts`                         |

### 3.2. Revue statique du dépôt

- Aucun fichier `.env` versionné, à part `.env.example`. Aucune clé privée ni aucun jeton dans les
  fichiers suivis. La seule occurrence trouvée est un mot de passe volontairement faux dans un test.
- Aucune requête SQL non paramétrée (`$queryRawUnsafe` / `$executeRawUnsafe` absents ; les requêtes
  brutes utilisent `Prisma.sql`).
- Aucune injection HTML (`dangerouslySetInnerHTML` absent).
- Exports CSV : neutralisation des cellules interprétables comme formules (`csv.ts`).

### 3.3. Dépendances (`pnpm audit`)

| Paquet              | Gravité  | Origine                          | Traitement                                                                                           |
| ------------------- | -------- | -------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `cross-spawn` 7.0.6 | critique | ESLint (outil de développement)  | **corrigé** : forcé en ≥ 7.1.0 (`pnpm-workspace.yaml`)                                               |
| `effect` 3.20.0     | élevée   | configuration de Prisma          | **corrigé** : forcé en ≥ 3.22.1                                                                      |
| `glob` 11.1.0       | modérée  | construction de la PWA (Workbox) | **non corrigé** : correctif dans une version majeure ; jamais exécuté à l'exécution de l'application |
| `minimatch` 10.2.6  | modérée  | idem                             | idem                                                                                                 |

Après correction : 2 vulnérabilités modérées restantes, limitées à la construction. Lint, typage,
283 tests unitaires et d'API, et construction : tous réussis.

### 3.4. Restant à traiter avant la production

1. **Content-Security-Policy** : absente sur l'application web (Next.js exige un nonce par requête
   pour une politique stricte), désactivée sur l'API pour l'interface Swagger. À mettre en place avec
   l'hébergement, ainsi que les en-têtes de la PWA statique.
2. **Documentation OpenAPI** (`/docs`) : exposée quel que soit le mode. À désactiver ou protéger en
   production.
3. Changement de mot de passe par l'utilisateur et authentification renforcée des comptes
   privilégiés (voir `SECURITY_NOTES.md` §10).
4. Revue OWASP ASVS / MASVS complète, par un tiers.

## 4. Avertissement `pg` (« client.query() when the client is already executing a query »)

- **Cause établie** : à l'intérieur d'une transaction interactive, le moteur de requêtes de Prisma 7
  (adaptateur `@prisma/adapter-pg` 7.10.1) charge **en parallèle** les relations sœurs d'une même
  requête (par exemple `roles`, `agency` et `agencyScopes` d'un utilisateur) sur l'unique connexion
  de la transaction. Reproduit par un script minimal ; sans transaction, ou avec des relations
  imbriquées sur un seul niveau, l'avertissement n'apparaît pas.
- **Impact actuel** : aucun. Le pilote `pg` 8 met ces requêtes en file sur la connexion ; les
  résultats sont exacts (tous les tests réussissent).
- **Risque** : `pg` 9 supprimera cette mise en file. La dépendance est contrainte à `^8.16.0`, donc
  une installation ordinaire ne peut pas passer à `pg` 9.
- **Décision** : ni modification du code ni masquage de l'avertissement. À revoir lors du passage à
  Prisma 8 (actuellement en version candidate), ou si Prisma sérialise ces chargements.

## 5. Erreurs bloquantes

Aucune erreur bloquante connue à cette date. Le défaut de synchronisation trouvé pendant le lot 5.4 a
été corrigé : une opération mise en file pendant une synchronisation attendait le passage périodique
(commit `860f847`, test de non-régression).
