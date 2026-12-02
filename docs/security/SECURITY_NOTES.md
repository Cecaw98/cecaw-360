# Notes de sécurité — CECAW 360

Document vivant, complété à chaque étape. Il décrit les protections réellement en place, leurs limites,
et les mesures requises **avant toute utilisation avec des données réelles**.

## 1. Authentification et sessions (étape 1, D-008)

| Mesure                  | Mise en œuvre                                                                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Comptes nominatifs      | matricule unique ; connexion par matricule ou e-mail                                                                                                                                 |
| Mots de passe           | Argon2id (m = 19 MiB, t = 2, p = 1, paramètres OWASP), `@node-rs/argon2`                                                                                                             |
| Tentatives répétées     | verrouillage 15 min après 5 échecs (paramétrable) ; 10 tentatives/min/IP (limiteur) ; temps de réponse égalisé pour un identifiant inconnu                                           |
| Jeton d'accès           | JWT HS256 de **15 min**, en cookie `httpOnly`, `SameSite=Strict`, `Secure` en HTTPS                                                                                                  |
| Jeton de renouvellement | valeur opaque de 48 octets ; **seul son hash SHA-256 est stocké** ; cookie restreint à `/api/v1/auth` ; usage unique (rotation) ; durée maximale d'une famille de sessions : 12 h    |
| Révocation              | chaque requête recharge la session en base : une déconnexion ou une révocation invalide immédiatement le jeton d'accès                                                               |
| Vol de jeton            | la réutilisation d'un jeton déjà tourné révoque toute la famille de sessions et est journalisée (`AUTH_REFRESH_REUSE_DETECTED`)                                                      |
| CSRF                    | jeton HMAC dérivé de la famille de sessions, envoyé dans l'en-tête `x-csrf-token` pour toute méthode non sûre ; conservé en mémoire côté client, jamais en cookie ni en localStorage |
| Stockage navigateur     | aucun jeton dans localStorage / IndexedDB (vérifié par test E2E) ; le mobile ne stocke qu'un identifiant de terminal pseudonyme                                                      |

**Avant données réelles** : authentification renforcée (second facteur) des comptes privilégiés
(§5.3) ; HTTPS de bout en bout ; rotation des secrets `JWT_ACCESS_SECRET` / `COOKIE_SECRET` par environnement.

## 2. Contrôle d'accès (règle 1)

- Permissions `ressource:action:portée` centralisées dans `packages/shared/src/permissions`.
- Une ressource rattachée à une agence n'admet que les portées `OWN` et `AGENCY`. `AGENCY` = agences
  listées **explicitement** dans `UserAgencyScope` (avec dates de validité). Aucun rôle n'implique
  « toutes les agences » — test unitaire dédié.
- Contrôle objet par objet dans les services : un objet hors périmètre renvoie **404** (son existence
  n'est pas révélée). Un filtre `agencyId` demandé est intersecté avec le périmètre, jamais ajouté.
- L'administrateur IT n'a aucune permission sur les rapports métier.

## 3. Intégrité des données

- Triggers PostgreSQL (migration `protections_append_only`) : versions de rapport, addenda, historiques
  de mission, d'action et de lieu, et journal d'audit sont en **ajout seul** ; un rapport soumis ne peut
  plus être modifié (seule la revue hiérarchique l'est) ni supprimé ; les métadonnées des preuves sont
  immuables.
- Aucune suppression en cascade dans le schéma.
- Journal d'audit chaîné (SHA-256 de chaque événement incluant l'empreinte du précédent), écritures
  sérialisées par verrou consultatif ; `AuditService.verifyChain()` détecte un maillon falsifié (testé).

**Limites connues (à traiter avant données réelles)** :

1. `TRUNCATE` ne déclenche pas les triggers de ligne.
2. Le rôle `cecaw_app` est **propriétaire** des tables : il pourrait désactiver un trigger. Il faut
   séparer un rôle propriétaire (migrations) d'un rôle d'exécution de l'API sans droit DDL, et révoquer
   `TRUNCATE` au rôle d'exécution.
3. Une empreinte SHA-256 ne garantit pas une inaltérabilité juridique : prévoir un horodatage ou un
   ancrage externe de la chaîne d'audit, et des sauvegardes protégées.

## 4. Séparation DEMO / PRODUCTION (règle 13)

- Garde à trois contrôles avant toute écriture massive ou suppression : `APP_MODE=DEMO`, nom de base
  attendu, marqueur posé sur la base par `db:setup`. Testée (refus en mode PRODUCTION, refus d'une base
  autre que la base DEMO).
- Bases distinctes : `cecaw360_demo`, `cecaw360_shadow` (Prisma), `cecaw360_test` (tests).
- Prisma refuse de plus une réinitialisation lancée par un agent IA sans consentement explicite.

## 5. Journalisation

- Journaux techniques (pino) : cookies, en-têtes d'autorisation et CSRF, mots de passe masqués ; le
  corps des requêtes n'est pas journalisé. Vérifié : ni mot de passe ni cookie dans le journal d'un
  démarrage réel.
- Étape 5 (D-028) : la chaîne de requête des URL est masquée dans les journaux techniques
  (`/api/v1/search?[masqué]`). Elle peut contenir un texte recherché ou un filtre nominatif ; avant ce
  correctif, les filtres `?q=` des listes de clients et de prospects étaient journalisés en clair.
  Vérifié sur une requête réelle. La recherche est auditée (`SEARCH_PERFORMED`) sans le texte saisi.
- Les échecs de connexion sont audités avec un motif (`BAD_PASSWORD`, `LOCKED`…) mais sans l'identifiant
  saisi ni le mot de passe.

## 6. Application web et PWA

- En-têtes : helmet sur l'API ; `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` sur le web.
- CORS limité aux deux origines configurées, avec `credentials`.
- Service worker de la PWA : seul le « shell » est mis en cache ; **aucune réponse de l'API**.
- Aucun secret dans les bundles front (vérifié par recherche des valeurs du `.env` dans `dist/` et `.next/`).

## 7. Poste de développement

- PostgreSQL écoute actuellement sur toutes les interfaces (`listen_addresses = '*'`) : recommandation
  de le limiter à `localhost`.
- Le mot de passe superutilisateur PostgreSQL du poste a été communiqué en clair pendant la mise en
  place : ne pas le réutiliser ailleurs.

## 8. Données hors connexion sur le terminal (étape 3, D-016)

| Mesure             | Mise en œuvre                                                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Minimisation       | file d'opérations, brouillons, missions et fiches minimales consultées ; aucun solde ni pièce d'identité                                        |
| Chiffrement        | charges utiles de la file, brouillons, cache et photos chiffrés en AES-GCM 256 bits ; IV aléatoire par enregistrement                           |
| Clé                | générée par le navigateur, **non extractible** (WebCrypto), conservée dans IndexedDB, détruite à la déconnexion                                 |
| Déconnexion        | purge complète (données, file, photos, clé) ; bloquée tant que des opérations ne sont pas confirmées, sauf confirmation explicite de leur perte |
| Changement d'agent | si un autre agent se connecte sur le même navigateur, les données locales du précédent sont purgées                                             |
| Jetons             | aucun jeton stocké localement (D-008) ; session expirée hors connexion = reconnexion avant synchronisation, sans perte des brouillons           |
| Succès             | « Transmis » n'est affiché qu'après confirmation du serveur (opération SYNCED)                                                                  |

**Limites (à présenter honnêtement)** :

1. La clé non extractible empêche la lecture des fichiers du navigateur hors session, mais **pas** l'usage des données par une personne qui dispose du téléphone déverrouillé et de la session ouverte.
2. Un terminal compromis (logiciel malveillant, navigateur modifié) n'est pas protégé.
3. Le stockage d'un navigateur peut être effacé par l'utilisateur ou le système : des opérations non synchronisées seraient alors perdues. L'écran « Opérations en attente » rend cet état visible.
4. Avant toute donnée réelle hors connexion (§4.13) : validation par la sécurité de CECAW, verrouillage du terminal imposé (gestion de flotte), durée maximale de conservation locale.

## 9. Preuves photographiques (étape 3, D-009)

- Stockage privé sur disque (`EVIDENCE_STORAGE_DIR`, hors dossier public, exclu de Git) ; la base ne contient que les références.
- Type vérifié par **signature binaire** (JPEG, PNG, WebP) : le type annoncé par le client n'est pas cru. Taille plafonnée à 5 Mo (refus au-delà). Empreinte SHA-256 enregistrée et contrôlée par `pnpm demo:check`.
- Aucune URL publique : lecture par `GET /evidence/:id` avec les droits du rapport (auteur ou périmètre d'agence), en-tête `Cache-Control: private, no-store`.
- Compression côté téléphone : le réencodage supprime les métadonnées EXIF (dont la position GPS de l'appareil photo).
- Trigger en base : métadonnées immuables, suppression impossible une fois le rapport soumis.
- **À prévoir** : analyse antivirus des fichiers avant une utilisation réelle, chiffrement du stockage au repos, politique de conservation homologuée.

## 10. Administration des comptes et journal d'audit (étape 5, D-030)

- Gestion réservée à `user:manage` (Administrateur IT) ; consultation par `user:read`, limitée aux comptes dont tout le périmètre est inclus dans celui du lecteur. Aucune action sur son propre compte ; aucune agence attribuable hors de son périmètre.
- Désactivation : toutes les sessions sont révoquées dans la même transaction ; les droits et l'état du compte sont relus à chaque requête, un changement de rôle ou de périmètre s'applique donc immédiatement.
- Mot de passe provisoire : 16 caractères aléatoires (`crypto.randomBytes`), haché en Argon2id, remis une seule fois dans la réponse (`Cache-Control: no-store`), jamais journalisé ni audité.
- **Limite** : l'utilisateur ne peut pas encore changer son mot de passe ni être contraint de le faire à la première connexion. À développer avant toute utilisation avec des données réelles, avec l'authentification renforcée des comptes privilégiés (§5.3).
- Journal d'audit : lecture par `audit:read` (Contrôle et audit, Administrateur IT). Un événement rattaché à une agence n'est visible que dans ce périmètre ; un événement sans agence (connexions, imports, recherches, administration) n'est visible que d'un lecteur dont le périmètre couvre toutes les agences. La vérification de la chaîne (`/audit/integrity`) recalcule toutes les empreintes.

## 11. À traiter aux étapes suivantes

Contrôles réalisés à l'étape 5 (en-têtes, cookies, CORS, dépendances, revue statique) et points restant avant la production (Content-Security-Policy, documentation OpenAPI exposée, changement de mot de passe, revue ASVS / MASVS par un tiers) : voir `docs/testing/CONTROLES_QUALITE.md` §3.

## Synchronisation automatique — D-034

Le service worker utilise la même file chiffrée IndexedDB que l’application. Avant de transmettre, il compare le propriétaire de la file avec `/auth/me`, puis utilise les cookies HttpOnly et un CSRF obtenu en mémoire. Aucune session ni aucun secret supplémentaire ne sont persistés. Web Locks sérialise page, onglets et worker lorsqu’il est disponible ; les clés d’idempotence côté serveur restent la garantie contre les doublons. Session absente ou différente : file conservée, pas d’envoi sous le compte d’un tiers.

Seuls les fichiers du shell PWA sont précachés. Aucun cache HTTP des réponses API, aucun GPS de fond. Les erreurs réseau restent en attente ; les erreurs métier restent visibles. Le service worker ne peut pas forcer le système d’exploitation à se réveiller, récupérer un réseau absent ou contourner une session expirée.

La génération WebCrypto de la clé a été déplacée hors de la transaction IndexedDB, avec double vérification transactionnelle de la clé déjà créée par un autre contexte. Cela évite `PrematureCommitError` sans remplacer une clé existante.

## Complément D-035

L’agent consulte les clients et dossiers de son agence explicitement autorisée, y compris ceux affectés à un autre agent de cette agence. Aucun accès interagences implicite. Les références bancaires restent en lecture seule ; les consultations de prêts sont auditées. Chaque garantie/caution localisée doit dépendre du client sélectionné, avec transaction intégrale et rejeu idempotent. Les droits de lecture des lieux sont appliqués aussi aux fiches de consultation.

La matrice des profils existants est réservée à role:manage, limitée au plafond statique approuvé et interdit de modifier un profil détenu par l’acteur. Motif, révision et journal transactionnel obligatoires. Réinitialiser un mot de passe révoque les sessions et ne journalise jamais le secret provisoire. Les données de prêts ne sont pas ajoutées au cache mobile ; les opérations de localisation utilisent la file chiffrée existante.

D-036 : exception à l’interdiction de modifier un profil détenu pour ADMIN_IT, afin de rendre ses habilitations administrables. Les cinq droits essentiels de gestion de l’administration sont obligatoires et validés côté API, y compris lorsqu’une requête contourne l’interface. Plafond métier inchangé, motif, contrôle de révision et audit conservés.

D-037 remplace expressément l’interdiction historique des opérations métier pour ADMIN_IT, à la demande de l’utilisateur pour la formation et l’assistance. Le profil reçoit l’union des habilitations et des équivalents AGENCY pour ses droits OWN ; ses agences attribuées restent la frontière d’accès. Aucun contournement des états métier, des rapports figés, de l’affectation des missions ou de la séparation auteur/contre-vérificateur. Les actions IT demeurent attribuées au compte IT dans l’audit.

## Garanties et cautions déclarées sur le terrain — D-041

- Saisie autorisée par `guarantee:create:AGENCY` ET lecture du crédit, dans l’agence du crédit ; un crédit d’une autre agence répond 404 sans révéler son existence. L’enregistrement de lieux exige en plus `location:create`.
- Mobile : la déclaration (nom et téléphone de la caution compris) transite par la file chiffrée existante ; rien n’est stocké en clair dans IndexedDB, aucune donnée financière n’est mise en cache.
- Journal d’audit : identifiants, type de garantie, nombre de lieux et horodatages ; jamais le nom ni le téléphone d’une caution.
- Aucune écriture vers les systèmes bancaires ; les éléments déclarés portent `sourceSystem = CECAW360` et la mention « non rapprochée », sans fusion automatique avec les références importées.
- GPS ponctuel, à la demande, proposé uniquement sur le terminal mobile ; un lieu relevé est « visité », jamais « vérifié » d’office.

## Lots E, F et B — D-042 à D-044

Les positions proviennent exclusivement de relevés ponctuels existants. Les lectures de carte, de parcours et de liste d’agents sont authentifiées, habilitées, bornées par agence et auditées ; réponses privées sans cache. Les traits n’attestent pas le chemin réel. Les photos sans identifiant de terminal fiable restent non associées à un appareil ; plusieurs terminaux d’un agent restent distincts.

Les paramètres globaux exigent une révision attendue et un motif, dans une transaction avec audit. Aucun secret ni règle d’intégrité n’est modifiable depuis Configurations ; les rapports soumis restent figés.

`agency:manage:GLOBAL` constitue une exception réservée à la création d’une nouvelle agence, sans portée de lecture globale. Région active et code unique vérifiés ; CSRF et idempotence ; agence et périmètre du créateur créés et audités atomiquement. Les autres utilisateurs ne reçoivent aucun accès implicite. Les créations de prospects web suivent les mêmes contrôles d’agence et d’idempotence que le terrain.
