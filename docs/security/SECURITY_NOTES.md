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

## 8. À traiter aux étapes suivantes

Stockage privé des preuves et contrôle MIME/taille (étape 3) ; chiffrement et minimisation des données
hors connexion dans IndexedDB et limites sur terminal partagé (étape 3) ; contrôle des exports (étape 4) ;
revue OWASP ASVS / MASVS des points pertinents (étape 5).
