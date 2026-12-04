# CECAW 360 — Registre des décisions

Ce document complète `docs/CAHIER_DES_CHARGES.md` sur les points que celui-ci ne précise pas ou sur lesquels il est incohérent.
En cas de contradiction, **une décision enregistrée ici prévaut** sur le cahier des charges pour le point concerné.
Une décision n'est jamais réécrite : une décision modifiée est remplacée par une nouvelle entrée qui la cite.

Les valeurs marquées **provisoires** sont des valeurs de démonstration, non homologuées par CECAW.

| ID    | Sujet                                                     | Statut                        | Date       |
| ----- | --------------------------------------------------------- | ----------------------------- | ---------- |
| D-001 | Base PostgreSQL native (pas de Docker)                    | Validée                       | 2026-11-27 |
| D-002 | Cycle de vie des promesses de paiement                    | Validée                       | 2026-11-27 |
| D-003 | Transitions des missions                                  | Validée                       | 2026-11-27 |
| D-004 | Statuts du rapport (trois dimensions séparées)            | Validée                       | 2026-11-27 |
| D-005 | Seuils et règles de K01, K02 et K10                       | Validée (valeurs provisoires) | 2026-11-27 |
| D-006 | Portefeuille unique de 120 débiteurs                      | Validée                       | 2026-11-27 |
| D-007 | Date d'ancrage de la démonstration                        | Validée                       | 2026-11-27 |
| D-008 | Authentification par cookies httpOnly                     | Validée                       | 2026-11-27 |
| D-009 | Stockage des preuves                                      | Validée                       | 2026-11-27 |
| D-010 | Détection des missions redondantes                        | Validée                       | 2026-11-27 |
| D-011 | Échéance du 17 décembre maintenue                         | Validée                       | 2026-11-27 |
| D-012 | Données fictives sur 6 mois, seed incrémental             | Validée                       | 2026-11-27 |
| D-013 | Missions spontanées : politique par type                  | Validée                       | 2026-11-27 |
| D-014 | Clôture des missions après soumission du rapport          | Validée                       | 2026-11-27 |
| D-015 | Seuils GPS provisoires                                    | Validée                       | 2026-11-28 |
| D-016 | Protection des données hors connexion sur le terminal     | Validée                       | 2026-11-28 |
| D-017 | Carte des lieux : OpenStreetMap en ligne, liste en repli  | Validée                       | 2026-11-28 |
| D-018 | Formulaires métier v1 de démonstration                    | Validée                       | 2026-11-28 |
| D-019 | Couverture des débiteurs : populations P, A, C et période | Validée                       | 2026-11-28 |
| D-020 | Règles de K03, K04 et K05                                 | Validée                       | 2026-11-28 |
| D-021 | Statuts et alertes calculés à la lecture                  | Validée                       | 2026-11-28 |
| D-022 | Contre-vérification réalisée sur la PWA                   | Validée                       | 2026-11-28 |
| D-023 | Périmètre de l'étape 4 et scénario 4 de démonstration     | Validée                       | 2026-11-28 |
| D-024 | Contre-vérification : formulaire composé et droits        | Validée                       | 2026-11-30 |
| D-025 | Actions de suivi : création, cycle de vie, relances       | Validée                       | 2026-11-30 |
| D-026 | Recouvrement : période, portefeuille, promesses           | Validée                       | 2026-11-30 |
| D-027 | Calcul des indicateurs K01 à K10                          | Validée                       | 2026-11-30 |
| D-028 | Recherche transversale                                    | Validée                       | 2026-12-01 |
| D-029 | Import contrôlé des référentiels                          | Validée                       | 2026-12-01 |
| D-030 | Administration minimale et journal d'audit                | Validée                       | 2026-12-01 |
| D-031 | Tournées hors MVP ; écrans du §4.25 par renvoi            | Validée                       | 2026-12-01 |
| D-032 | Ancrage des dates le jour de la démonstration             | Validée                       | 2026-12-01 |

---

## D-001 — Base PostgreSQL native

- **Contexte :** Docker n'est pas disponible sur le poste de développement. Le cahier des charges prévoit PostgreSQL via Docker.
- **Décision :** PostgreSQL 19 installé en natif sous Windows (service `postgresql-x64-19`, port 5432).
  - Le superutilisateur `postgres` sert uniquement aux scripts d'administration : création des bases et du rôle applicatif.
  - L'API se connecte avec un rôle dédié non superutilisateur, `cecaw_app`.
  - Base de démonstration : `cecaw360_demo`.
- **Conséquences :**
  - Un `docker-compose.yml` reste fourni pour les autres postes et le déploiement, mais il n'est pas requis localement.
  - La compatibilité de Prisma avec PostgreSQL 19 est à vérifier à la première migration.
  - Recommandation : limiter `listen_addresses` à `localhost` sur le poste de développement.

## D-002 — Cycle de vie des promesses de paiement

Complète les sections 3.11 et 4.23.

| Statut                                          | Établi par               | Condition                                                                         |
| ----------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------- |
| `RECORDED`                                      | Calcul (lecture)         | Promesse saisie, date promise à plus de `PROMISE_DUE_SOON_DAYS` jours             |
| `DUE`                                           | Calcul (lecture)         | Date promise dans les `PROMISE_DUE_SOON_DAYS` jours (défaut **3**, provisoire)    |
| `PENDING_VERIFICATION`                          | Calcul (lecture)         | Date promise dépassée, aucun résultat de vérification. Affiché **« À VÉRIFIER »** |
| `HONORED` / `PARTIALLY_HONORED` / `NOT_HONORED` | Vérification enregistrée | Voir ci-dessous                                                                   |
| `DISPUTED`                                      | Vérification enregistrée | Contestation déclarée                                                             |

- Les trois premiers statuts sont **déduits des dates à la lecture**, sans tâche planifiée. Seuls les résultats de vérification sont stockés.
- Une **vérification manuelle** est autorisée pour le MVP, à quatre conditions :
  - elle est faite par un profil `RECOUVREMENT` ou `CONTROLE_AUDIT` ;
  - ce profil est **différent de l'agent** qui a enregistré la promesse ;
  - la **source** est obligatoire (`verificationSource`, par exemple une référence de relevé) ;
  - le montant vérifié (`verifiedPaymentAmount`, Decimal) et la date sont renseignés, et l'opération est journalisée dans `AuditEvent`.
- Le rapprochement automatique n'est **pas implémenté** : il dépend d'un import de paiements de référence et d'une règle de rapprochement homologuée.
- La déclaration d'un agent ne fixe **jamais** à elle seule un statut `HONORED`, `PARTIALLY_HONORED` ou `NOT_HONORED`.
- **K09** ne prend en compte que les promesses échues ayant un résultat de vérification. S'il n'y en a aucune : « DONNÉES NON DISPONIBLES ».

## D-003 — Transitions des missions

Complète la section 4.4. Source unique de vérité : `packages/shared/src/workflows/`.

```
DRAFT            → PLANNED, CANCELLED
PLANNED          → ASSIGNED, POSTPONED, CANCELLED
DECLARED         → IN_PROGRESS (si le type et le profil l'autorisent sans validation), ASSIGNED, CANCELLED
ASSIGNED         → ACCEPTED, IN_PROGRESS, ASSIGNED (réaffectation), POSTPONED, CANCELLED
ACCEPTED         → IN_PROGRESS, ASSIGNED (réaffectation), POSTPONED, CANCELLED
IN_PROGRESS      → REPORT_SUBMITTED
REPORT_SUBMITTED → CLOSED
POSTPONED        → PLANNED, ASSIGNED (avec nouvelle date), CANCELLED
CLOSED, CANCELLED : statuts finaux
```

- `ACCEPTED` est facultatif : démarrer une mission vaut acceptation.
- Une mission `IN_PROGRESS` ne peut plus être annulée. Une visite qui échoue donne un rapport dont le résultat est « non réalisée ».
- **« En retard » n'est pas un statut.** Il est calculé : fin prévue dépassée, statut antérieur à `REPORT_SUBMITTED`.
- Un **motif est obligatoire** pour `POSTPONED`, `CANCELLED` et toute réaffectation.
- Chaque réaffectation crée une ligne `MissionAssignment` et révoque la précédente (`revokedAt`). Rien n'est supprimé.

## D-004 — Statuts du rapport

Complète les sections 3.8 et 4.12. Trois dimensions **indépendantes** :

1. **Statut du rapport** : `DRAFT` → `SUBMITTED` (figé). Un addendum ne change pas ce statut.
2. **Cohérence GPS et temporelle** : `ON_SITE_COHERENT`, `OFF_SITE_REVIEW`, `LATE_REPORT`, `GPS_UNAVAILABLE`, `GPS_INACCURATE`, `REFERENCE_UNVERIFIED`, `REQUIRES_REVIEW`, chacun accompagné de son explication. Aucune qualification de fraude.
3. **Revue hiérarchique** (`verificationStatus`) : `NOT_REVIEWED`, `REVIEWED`, `COUNTER_VERIFIED`, `REQUIRES_REVIEW`.

## D-005 — Seuils et règles de K01, K02 et K10

Toutes les valeurs ci-dessous sont **provisoires, non homologuées**, configurables et affichées comme telles.

| Paramètre                            | Valeur provisoire | Usage                                                                                                |
| ------------------------------------ | ----------------- | ---------------------------------------------------------------------------------------------------- |
| `MAX_REPORT_DELAY_MINUTES`           | **60**            | K10 et statut `LATE_REPORT` : délai fin de visite (`checkOutAtDevice`) → saisie (`recordedAtDevice`) |
| `REPORT_SUBMISSION_DEADLINE_MINUTES` | **1440** (24 h)   | K02 : délai fin de visite → réception serveur (`submittedAtServer`)                                  |
| `PROMISE_DUE_SOON_DAYS`              | **3**             | D-002                                                                                                |
| `DUPLICATE_WINDOW_DAYS`              | **3**             | D-010                                                                                                |

- **K01 :**
  - dénominateur = missions dont la date prévue tombe dans la période, hors `DRAFT` et hors `CANCELLED` ;
  - une mission reportée compte à sa nouvelle date ;
  - numérateur = missions `CLOSED` de ce dénominateur.
- **K02 :**
  - rapports attendus = missions éligibles dont la fin de visite, ou à défaut la fin prévue, tombe dans la période ;
  - un rapport attendu mais jamais reçu compte comme **hors délai**.
- `MAX_GPS_DISTANCE_METERS` et `MAX_GPS_ACCURACY_METERS` restent à fixer à l'étape 3, comme valeurs provisoires.

## D-006 — Portefeuille unique de 120 débiteurs

- **Contexte :** la section 6.3 prévoit 60 débiteurs pour 100 crédits, et la section 6.6 prévoit 120 débiteurs éligibles. Mélanger les deux fausserait le tableau de bord Direction. Et 120 débiteurs, dont certains ont plusieurs crédits, ne tiennent pas dans 100 crédits.
- **Décision (option A) :** un **seul portefeuille de démonstration** :
  - **120 débiteurs distincts** en impayé sur **un seul snapshot** ;
  - environ **140 crédits** ;
  - **75** débiteurs distincts avec action, dont **48** avec contact effectif et 27 avec tentative seulement ;
  - **45** débiteurs sans action.
- **Résultats attendus** : 62,5 % / 40 % / 45, directement sur les tableaux de bord Direction et Recouvrement. Ils sont calculés depuis la base et ne figurent que dans les tests et dans `README_DEMO.md`.
- Le seed inclut volontairement des débiteurs à plusieurs crédits et plusieurs visites chez un même débiteur, pour prouver l'absence de double comptage.
- **Écart avec la section 6.3 :** 120 débiteurs au lieu de 60, environ 140 crédits au lieu de 100. Les autres volumes de la section 6.3 sont inchangés.

## D-007 — Date d'ancrage de la démonstration

- `DEMO_ANCHOR_DATE` : si elle n'est pas renseignée, c'est **la date du jour** qui sert de référence (développement). Pour les répétitions et le jour J, on la fixe à `2026-12-17`.
- Toutes les dates du seed sont calculées par rapport à cette ancre. On retrouve donc « aujourd'hui », « en retard » et « échue » à chaque réinitialisation.

## D-008 — Authentification

- Le jeton d'accès (JWT) dure **15 min** et le jeton de renouvellement **12 h**, une journée terrain. Le jeton de renouvellement est hashé en base et révocable (`RefreshSession`).
- Les deux sont stockés en **cookies `httpOnly`**, `SameSite=Strict`, `Secure` hors localhost. Rien n'est stocké dans localStorage ou IndexedDB.
- Protection CSRF par jeton envoyé dans un en-tête (double soumission) sur les requêtes qui modifient des données.
- **Conséquence :** un agent hors connexion pendant plus de 12 h doit se reconnecter avant de synchroniser. Ses brouillons et sa file d'attente sont conservés sur le terminal.

## D-009 — Stockage des preuves

- Fichiers rangés dans `storage/evidence/`, un dossier privé, hors de tout dossier public et exclu de Git. La base ne conserve que les références.
- La lecture passe par un endpoint authentifié qui vérifie permission et périmètre d'agence. Aucune URL publique permanente.
- Limite de **5 Mo** par fichier, après compression côté mobile. Formats acceptés : `image/jpeg`, `image/png`, `image/webp`, contrôlés côté serveur. Empreinte SHA-256 enregistrée.
- Durée de conservation : paramètre configurable, à homologuer par CECAW.

## D-010 — Détection des missions redondantes (F-005)

- Une alerte est levée si une autre mission non annulée vise **la même cible** à moins de `DUPLICATE_WINDOW_DAYS` jours (3 par défaut).
- L'alerte est **non bloquante**. Le créateur peut confirmer en saisissant une justification, qui est enregistrée.

## D-011 — Échéance du 17 décembre maintenue

- **Décision :** la date de démonstration du 17 décembre 2026 est maintenue, sans réduction formelle du périmètre MVP.
- **Mise en œuvre :**
  - À l'intérieur de chaque étape, les tâches qui servent les scénarios de démonstration (section 6.9) sont faites en premier.
  - Les fonctionnalités hors scénario sont faites en fin d'étape : F-005 doublons, F-021 recherche transversale, F-024 imports, tournées, exports secondaires.
  - Tout retard qui menace un scénario est signalé dès qu'il apparaît, dans le compte rendu d'étape.
- **Calendrier cible :**

| Étape                               | Fin visée |
| ----------------------------------- | --------- |
| 1 — Socle, base, authentification   | 30/11     |
| 2 — Planification                   | 03/12     |
| 3 — Exécution mobile et rapports    | 08/12     |
| 4 — Vérification, actions, KPI      | 12/12     |
| 5 — Seed, tests, recette, livraison | 15/12     |
| Répétitions et correctifs           | 16/12     |

## D-012 — Données fictives sur 6 mois, seed incrémental

- **Contexte :** les volumes minimaux de la section 6 (120 missions) ne permettent ni d'apercevoir les fonctionnalités en cours de développement, ni de visualiser des tendances KPI.
- **Décision :**
  - **Seed incrémental :** chaque étape enrichit le seed avec les données de ses fonctionnalités (étape 1 : référentiels, comptes, clients, prospects, lieux ; étape 2 : missions ; étape 3 : visites et rapports ; étape 4 : contre-vérifications, actions, promesses, snapshots ; étape 5 : consolidation et `demo:check`).
  - **Historique de 6 mois**, calculé à partir de `DEMO_ANCHOR_DATE` (D-007).
  - **Volumes :** environ 3 missions par agent et par jour ouvré, soit 4 000 à 5 000 missions ; environ 600 clients, 250 prospects, 500 lieux. Les volumes de référentiels de la section 6.2 sont inchangés.
  - **Snapshots débiteurs mensuels** (6 arrêtés). Le dernier respecte exactement D-006.
  - **Variations réalistes** entre agences et agents, et cas limites présents (sans GPS, hors lieu, tardifs, divergences, actions échues, promesses dans tous les statuts, agence sans snapshot).
  - **Reproductible :** graine fixe ; profil réduit `SEED_PROFILE=small` pour les tests.
- **Limite assumée :** aucune tendance « avant / après » suggérant un effet mesuré de l'application. Le bandeau « DÉMONSTRATION — DONNÉES FICTIVES » est visible sur les tableaux de bord et les exports.
- **Écart avec la section 6 :** volumes supérieurs aux minimums ; les minimums restent couverts.

## D-013 — Missions spontanées : politique par type

Complète §4.4 et D-003 (statut `DECLARED`). Portée par `MissionType.spontaneousAllowed`.

| Type de mission            | Domaine        | Démarrage sans validation                                             |
| -------------------------- | -------------- | --------------------------------------------------------------------- |
| Visite de prospection      | PROSPECTION    | Oui                                                                   |
| Visite de recouvrement     | RECOVERY       | Oui                                                                   |
| Localisation de garantie   | GUARANTEE      | Oui                                                                   |
| Enquête crédit terrain     | CREDIT         | Non : affectation ou validation par un superviseur                    |
| Visite après décaissement  | CREDIT         | Non                                                                   |
| Supervision Épargne mobile | MOBILE_SAVINGS | Non                                                                   |
| Contre-vérification        | CONTROL        | Non (jamais déclarable spontanément : créée depuis un rapport, §4.19) |

- Une mission spontanée exige la permission `mission:create_spontaneous` **et** un motif (`spontaneousReason`).
- Type autorisé : la mission est créée en `DECLARED`, affectée à son déclarant, et peut être démarrée directement.
- Type non autorisé : la mission reste `DECLARED` jusqu'à son affectation par un superviseur (`DECLARED → ASSIGNED`).

## D-014 — Clôture des missions après soumission du rapport

Complète D-003 (`REPORT_SUBMITTED → CLOSED`) et conditionne K01.

- Types **sans revue hiérarchique obligatoire** (`requiresSupervisorReview = false`) : clôture automatique à la soumission du rapport (statut `CLOSED`, `closedAt` = date de soumission serveur).
- Types **avec revue obligatoire** (enquête crédit, visite après décaissement, contre-vérification) : la mission reste `REPORT_SUBMITTED` jusqu'à la relecture par un profil disposant de `report:review` ; la relecture la clôture.
- Le moment de clôture est conservé dans `MissionStatusHistory`.

## D-015 — Seuils GPS provisoires

Complète D-005. Valeurs de démonstration, non homologuées, affichées comme telles :

| Paramètre                 | Valeur provisoire |
| ------------------------- | ----------------- |
| `MAX_GPS_DISTANCE_METERS` | **150**           |
| `MAX_GPS_ACCURACY_METERS` | **50**            |

- La distance (Haversine) n'est calculée que si le lieu de référence est `VERIFIED` et si la précision de la capture est suffisante (§4.12).
- La position du téléphone et le lieu de référence restent deux informations distinctes ; aucune capture ne modifie le lieu de référence sans action explicite tracée dans `LocationHistory`.

## D-016 — Protection des données hors connexion sur le terminal

Complète §4.13 et la règle 12.

- **Minimisation** : seuls les missions du jour et à venir de l'agent, des fiches minimales des cibles, les brouillons et la file d'opérations sont conservés localement. Aucun solde ni pièce d'identité.
- **Chiffrement** des brouillons et des charges utiles de la file : AES-GCM avec une clé générée par le navigateur et **non extractible** (WebCrypto), conservée dans IndexedDB.
- **Déconnexion** : purge du cache local. Si des opérations ne sont pas synchronisées, la déconnexion est bloquée avec un avertissement ; elle n'est possible qu'après confirmation explicite de la perte de ces données.
- **Limites documentées** (SECURITY_NOTES) : la clé non extractible protège contre une lecture des fichiers du navigateur, pas contre une personne utilisant la session ouverte sur le terminal, ni contre un terminal compromis.
- Pas de JWT stocké localement (D-008) : une session expirée hors connexion impose une reconnexion avant synchronisation, sans perte des brouillons.

## D-017 — Carte des lieux

- Fonds de carte **OpenStreetMap** chargés en ligne (Leaflet), avec l'attribution « © les contributeurs d'OpenStreetMap ».
- Sans réseau ou si les tuiles ne se chargent pas, l'écran affiche la **liste** des lieux (adresse, coordonnées, statut de vérification).
- **Prérequis de la démonstration** : connexion Internet sur le poste de présentation.

## D-018 — Formulaires métier v1 de démonstration

- Les 7 formulaires (§4.9) sont créés en **version 1** avec des champs proposés pour la démonstration. **Ce ne sont pas des grilles officielles de CECAW.**
- Toute évolution crée une version N+1 ; un rapport conserve la version de sa création et est validé contre elle.
- `FORM_COUNTER_VERIFICATION` est complété à l'étape 4 (reprise des champs comparables).

## D-019 — Couverture des débiteurs : populations P, A, C et période

Complète §4.22 et D-006.

- **P** : débiteurs distincts (`clientId`) du **snapshot retenu**, par défaut le plus récent (`DebtorSnapshot.snapshotDate` maximale). Les snapshots de dates différentes ne sont jamais mélangés.
- **A** : débiteurs de P ayant au moins un **rapport de recouvrement soumis** dans la période, tentative sans contact comprise.
- **C** : débiteurs de P dont au moins un de ces rapports indique un **contact effectif**.
- Une action de suivi seule (`FollowUpAction`, par exemple « rappeler ») **ne compte pas** dans A : seule une intervention rapportée compte.
- **Période par défaut** : les 30 jours précédant la date de référence (D-007), modifiable par les filtres. La date du snapshot et la période sont toutes deux affichées.
- Comptage en distinct : plusieurs visites ou plusieurs crédits d'un même débiteur ne le comptent qu'une fois.

## D-020 — Règles de K03, K04 et K05

Valeurs et périmètres de démonstration, non homologués.

- **K03** : dénominateur = rapports soumis dans la période dont le lieu de référence est `VERIFIED` ; numérateur = ceux au statut `ON_SITE_COHERENT`.
- **K04** : dénominateur = missions `REPORT_SUBMITTED` ou `CLOSED` de la période, hors missions de contre-vérification ; numérateur = celles ayant une contre-vérification **soumise**.
- **K05** : dénominateur = actions dont l'échéance, passée, tombe dans la période ; numérateur = celles terminées (`completedAt`) au plus tard à l'échéance.

## D-021 — Statuts et alertes calculés à la lecture

- « Échue » (`OVERDUE`) est **déduit** de l'échéance à la lecture (échéance dépassée, action ni terminée, ni vérifiée, ni close), comme « en retard » pour les missions (D-003). Aucune tâche planifiée.
- Les alertes de §4.20 (actions échues, promesses proches de l'échéance, rapports non transmis, contre-visites à réaliser, missions en retard) sont calculées de la même façon.
- Les **notifications** internes ne sont enregistrées que pour des événements : action affectée, contre-vérification à réaliser, écart de gravité élevée. Pas d'e-mail ni de SMS.

## D-022 — Contre-vérification réalisée sur la PWA

- La contre-vérification est une mission `COUNTER_VERIFICATION` liée au rapport initial, réalisée par la PWA avec le même parcours que les autres missions (GPS ponctuel, photos, hors connexion).
- Elle ne peut pas être affectée à l'auteur du rapport initial (pas d'auto-contrôle, §4.19).
- La comparaison champ par champ (CONCORDANT, DIVERGENT, NON_VERIFIABLE, INCOMPLET) est calculée par les règles de `packages/shared` ; le superviseur fixe la gravité et commente. Le rapport initial n'est jamais modifié.

## D-023 — Périmètre de l'étape 4 et scénario 4 de démonstration

- **Scénario 4** : l'agent de recouvrement visite un débiteur **déjà couvert**. Les chiffres restent à 62,5 % / 40 % / 45, ce qui montre l'absence de double comptage.
- **Reportés à l'étape 5** : recherche transversale (F-021) et import des référentiels (F-024). Les tournées ne sont faites que si le calendrier le permet, sinon reportées à l'étape 5 ou hors MVP.
- Le nouveau seed impose une réinitialisation de la base DEMO, soumise à l'accord explicite de l'utilisateur.

## D-024 — Contre-vérification : formulaire composé, droits et indépendance

Complète §4.19 et D-022. Choix techniques du lot 4.1, validés par l'utilisateur le 2026-11-30.

- **Formulaire** : `FORM_COUNTER_VERIFICATION` v1 contient les champs communs de visite et les champs propres au contrôleur (lieu conforme, justificatifs consultés, conclusion). À l'exécution, il est **composé** avec la version figée du formulaire du rapport contrôlé : ses champs comparables y sont repris **avec leurs codes d'origine**, en section « Points contrôlés », facultatifs (un point non revérifié apparaît NON_VERIFIABLE). La suite à donner (`nextActions`, `nextActionDueDate`) et les règles transverses de saisie de l'agent ne sont pas reprises. La composition est déterministe, à partir des deux versions figées.
- **Comparaison** (règle partagée) : CONCORDANT si valeurs identiques ; DIVERGENT si différentes ; NON_VERIFIABLE si le contrôleur n'a pas pu vérifier (vide ou « Non vérifiable ») ; INCOMPLET si le constat initial est vide alors que le contrôleur a constaté. Le texte libre est affiché côte à côte **sans verdict automatique**. Un champ conditionnel affiché d'un seul côté est « sans objet » : l'écart est porté par le champ qui le conditionne. La présence sur le lieu est comparée d'après la distance au même lieu de référence (seuil provisoire de D-005).
- **Droits** : nouvelle permission `verification:execute` (superviseur, chef d'agence, responsable régional, contrôle et audit). Une mission de contrôle n'est jamais exécutable par un agent terrain, même affecté par erreur ; les superviseurs ne deviennent pas affectables aux missions ordinaires. `verification:review` permet de qualifier les écarts.
- **Indépendance** : le contrôleur n'est ni l'auteur du rapport contrôlé ni l'agent de la mission d'origine, à la création, à la réaffectation et à la soumission. Sa PWA reçoit la cible, les lieux et le formulaire, **jamais le constat initial**.
- **Gravité** : vide tant que l'encadrement ne l'a pas fixée (migration : la valeur par défaut LOW est supprimée). Le passage d'un écart à « élevée » notifie le ou les chefs d'agence et le planificateur de la contre-visite (D-021).
- **Rapport initial** : jamais modifié ; seule sa revue (`verificationStatus`, dimension distincte de D-004) passe à `COUNTER_VERIFIED`. Une contre-vérification soumise et le résultat de sa comparaison sont protégés par des triggers (ni modification, ni suppression).
- Une seule contre-vérification ouverte à la fois par rapport.

## D-025 — Actions de suivi : création, cycle de vie, relances et escalades

Complète §4.20, F-016, F-017 et D-021. Choix du lot 4.2. La création automatique et le hors connexion complet ont été choisis par l'utilisateur le 2026-11-30 ; l'ensemble a été validé par l'utilisateur le 2026-11-30.

- **Création automatique** à la soumission d'un rapport (hors contre-visite) : une action par rapport au plus (idempotente), affectée à l'auteur. Type : la « Prochaine action » de recouvrement (nouvelle visite, relance téléphonique, caution, transmission au chef d'agence), sinon « Suite à donner » si le champ « Actions à poursuivre » est renseigné. Rien pour « Aucune ». Échéance : la date saisie, en fin de journée à Douala, sinon un délai par défaut de **7 jours, provisoire** (`DEFAULT_ACTION_DUE_DAYS`).
- **Création manuelle** depuis une mission (F-016) ou depuis un écart de contre-vérification (action corrective, une par écart). Un agent ne déclare une action que pour lui-même ; l'encadrement l'affecte à toute personne habilitée de l'agence. L'échéance d'une nouvelle action doit être future.
- **Cycle de vie** : OPEN → IN_PROGRESS → COMPLETED → VERIFIED → CLOSED. « Échue » est déduite à la lecture (D-021). Le responsable démarre et déclare la réalisation avec un compte rendu obligatoire ; **la vérification est faite par l'encadrement, jamais par le responsable** ; la réouverture et la clôture sans objet exigent un motif. Une action ne se supprime jamais (trigger).
- **Heure de réalisation** : celle du terminal (saisie hors connexion possible), jamais postérieure à la réception par le serveur (tolérance de 5 minutes) ; la réception est conservée à part. C'est elle que K05 compare à l'échéance. L'historique est daté à l'enregistrement par le serveur.
- **Relance** (encadrement) : notifie le responsable. **Escalade** (responsable ou encadrement, motif obligatoire, une seule fois) : priorité « urgente », notifie les chefs d'agence et l'auteur de l'action. La modification (échéance future, responsable, priorité, description) est réservée à l'encadrement, motivée et historisée.
- **Notifications** : en plus de D-021, la relance et l'escalade sont des événements notifiés. Le texte ne contient que des références, aucune donnée personnelle.
- **Alertes** (`GET /alerts`) : actions échues, contre-visites à réaliser, missions en retard, rapports non transmis (visite terminée depuis plus de `REPORT_SUBMISSION_DEADLINE_MINUTES`, rapport non reçu), filtrées par périmètre. Les promesses proches de l'échéance arrivent au lot 4.3 et sont d'ici là renvoyées « DONNÉES NON DISPONIBLES ».

## D-026 — Recouvrement : période, portefeuille, droits et promesses

Complète §4.21–4.23, D-002, D-006, D-012 et D-019. Choix du lot 4.3, validés par l'utilisateur le 2026-11-30.

- **Période d'analyse** : les 30 jours qui se terminent à la fin du jour de référence (heure de Douala), jour de référence inclus ; par défaut le jour courant. Une intervention est datée par la réception du rapport par le serveur. La date du snapshot et la période sont affichées séparément.
- **Population** : débiteurs distincts du snapshot le plus récent (ou de celui demandé) dans le périmètre d'agence. Une agence sans débiteur dans le snapshot affiche « DONNÉES NON DISPONIBLES ».
- **Droits** : le profil `RECOUVREMENT` lit les débiteurs, crédits, clients et lieux **de son agence** (portée AGENCY au lieu de OWN) : le chargé de recouvrement suit tout le portefeuille d'impayés de l'agence et doit pouvoir consulter la fiche du débiteur qu'il visite. Les vérifications de promesse restent réservées aux profils `RECOUVREMENT` et `CONTROLE_AUDIT`, jamais à l'auteur (D-002).
- **Promesses** : une promesse au plus par mission de recouvrement, créée à la soumission du rapport si « promesse recueillie » est cochée, ou par `POST /recovery/promises` pendant ou après la visite. Le crédit retenu est celui du débiteur le plus en retard dans le dernier snapshot. La date promise ne peut pas être passée. La promesse déclarée est figée en base ; seule une première vérification peut être enregistrée.
- **Vérification manuelle** : le résultat choisi doit être cohérent avec le montant constaté (honorée : montant au moins égal ; partielle : montant non nul et inférieur ; non honorée : montant nul ; contestée : libre). La date constatée n'est ni future, ni antérieure à la promesse.
- **Données de démonstration** : crédits et 6 arrêtés mensuels fictifs (imports CLOUDBANK fictifs en lecture seule) ; libellés de classement par ancienneté du retard (1–30, 31–90, plus de 90 jours) **fictifs**, non issus d'une règle bancaire ; l'agence AG-06 sans snapshot ; profil de test porté à 150 clients pour reproduire exactement le jeu de D-006.

## D-027 — Calcul des indicateurs K01 à K10

Complète §4.27–4.29, D-002, D-005, D-019 et D-020. Choix d'interprétation du lot 4.4, validés par l'utilisateur le 2026-11-30.

- **Période par défaut** : les 30 jours se terminant à la fin du jour courant (Douala), comme la couverture (D-026) ; dates personnalisables. **Périmètre** : agences de `dashboard:read`, intersectées avec l'agence ou la région demandée ; une agence ou une région hors périmètre est refusée (403).
- **K02** : un rapport attendu dont le délai `REPORT_SUBMISSION_DEADLINE_MINUTES` n'est pas encore écoulé et qui n'est pas reçu n'est **pas encore compté** (ni attendu, ni hors délai) ; le nombre est indiqué en explication. Une fois le délai écoulé sans réception, il compte hors délai (D-005).
- **K03** : lieu de référence = celui de la mission, sinon le premier lieu actif géolocalisé de la cible (même règle que la cohérence du rapport), avec son statut de vérification **actuel**. Rapports retenus selon leur réception par le serveur dans la période.
- **K04** : missions retenues selon leur fin de visite (`completedAt`) dans la période.
- **K05** : actions dont l'échéance est dans la période et déjà passée ; réalisée dans les délais si l'heure de réalisation retenue (D-025) est au plus tard l'échéance.
- **K06 à K08** : même calcul que l'écran Recouvrement ; snapshot le plus récent **au plus tard à la fin de la période**. Si aucun débiteur du périmètre ne figure dans le snapshot : « DONNÉES NON DISPONIBLES ». Les filtres agent, type de mission et domaine ne s'y appliquent pas (signalé).
- **K09** : promesses dont la date promise est dans la période et passée ; dénominateur = vérifiées honorées, partielles ou non honorées. Les **contestées** sont exclues (statut financier non établi), comme les « À VÉRIFIER ». Aucune promesse vérifiable : « DONNÉES NON DISPONIBLES » (D-002).
- **K10** : rapports reçus dans la période dont la fin de visite est connue ; seuil provisoire `MAX_REPORT_DELAY_MINUTES` affiché.
- **Filtre agent** : agent affecté (K01, K02, K04), auteur du rapport (K03, K10), responsable de l'action (K05), auteur de la promesse (K09).
- Le filtre région est disponible dans l'API ; l'écran web filtre par agence.

## D-028 — Recherche transversale

Complète F-021 et T10. Plan de l'étape 5 validé par l'utilisateur le 2026-12-01.

- **Canal** : application web uniquement ; la PWA n'a pas de recherche transversale.
- **Portée** : missions, personnes (clients et prospects), lieux et actions. Au moins 2 caractères ; au plus 10 résultats par catégorie.
- **Droits** : chaque résultat est filtré objet par objet selon les mêmes règles que la liste correspondante (périmètre d'agence, affectation). Aucun résultat hors périmètre, pas même un compteur.
- **Audit** : la recherche est journalisée (acteur, horodatage, nombre de résultats) **sans le texte recherché**, qui peut contenir un nom.

## D-029 — Import contrôlé des référentiels

Complète F-024, T11, §1.6 et §3.12. Plan de l'étape 5 validé par l'utilisateur le 2026-12-01.

- **Contrat de données** : propre à CECAW 360, aux noms de colonnes neutres, documenté dans `docs/database/MAPPING_CLOUDBANK_AUXOBANK.md`. Aucun nom de table ou de colonne de CLOUDBANK ou AUXOBANK n'est inventé ; la correspondance réelle reste à établir avec la DSI.
- **Formats et entités** : CSV et JSON ; clients, crédits et snapshot des débiteurs. Garanties et cautions : hors import pour le MVP.
- **Déroulement** : aperçu (`POST /imports/preview`, aucune écriture), puis exécution (`POST /imports/execute`). Un fichier déjà importé (même source, entité et checksum) n'est jamais réimporté. Rejets ligne par ligne (`ImportReject`). Mise à jour sur la clé (source, identifiant source), jamais de suppression, aucune écriture vers les systèmes bancaires.
- **Mode DEMO** : un fichier qui ne se déclare pas fictif est refusé.
- **Droits** : exécution par ADMIN_IT ; consultation par ADMIN_FONCTIONNEL et CONTROLE_AUDIT.
- **Démonstration** : le fichier d'exemple porte une date de snapshot antérieure à celle du jeu pédagogique ; les chiffres 62,5 % / 40 % / 45 (D-006, D-027) ne changent donc pas.

## D-030 — Administration minimale et journal d'audit

Complète F-023, §5.3 et §5.5. Plan de l'étape 5 validé par l'utilisateur le 2026-12-01.

- **Utilisateurs** : création, désactivation avec révocation immédiate des sessions, réactivation, changement de rôle ou de périmètre d'agence. Chaque changement exige un motif et est audité. Aucun utilisateur ne modifie son propre compte.
- **Journal d'audit** : `GET /audit/events` en lecture pour CONTROLE_AUDIT et ADMIN_IT, filtré par périmètre.
- Les écrans de gestion des formulaires, des types de mission et des seuils restent hors de l'étape 5 (documentés comme restant à développer).

## D-031 — Tournées hors MVP ; écrans du §4.25 par renvoi

Remplace, pour les tournées, la mention conditionnelle de D-023. Validée par l'utilisateur le 2026-12-01.

- **Tournées** : hors MVP. Les tables `Tour` et `TourStop` existent mais ne sont pas exploitées ; la fonctionnalité est documentée comme restant à développer.
- **Écrans `/dashboard/agents`, `/dashboard/missions` et `/dashboard/controls`** : pas de nouvelle page ; ces adresses renvoient vers les vues existantes (répartition par agent, missions, contre-vérifications). La correspondance est documentée.

## D-032 — Ancrage des dates le jour de la démonstration

Complète D-007 et §6.9. Validée par l'utilisateur le 2026-12-01.

- Les chiffres de démonstration sont calculés sur une période glissante de 30 jours (D-026, D-027) ; ils ne sont exacts que si le seed est ancré au jour de la présentation.
- **Le 17/12/2026 au matin** : réinitialisation de la base DEMO, seed avec `DEMO_ANCHOR_DATE=2026-12-17`, puis `pnpm demo:check`. Chaque répétition suit la même procédure, ancrée à son propre jour.
- Toute réinitialisation reste soumise à l'accord explicite de l'utilisateur.

## D-033 — Administration et deux tableaux Kanban

Demande utilisateur du 01/12/2026 : un menu Administration pour les configurations et le Kanban du projet ; confirmation de deux tableaux (missions terrain et tâches de réalisation de CECAW 360).

- Administration : point d’entrée protégé par les permissions existantes, visible sur ordinateur et petite résolution.
- Configurations : modification des sept seuils existants par ADMIN_FONCTIONNEL, avec motif, contrôle de concurrence et audit transactionnel. Ce changement n’homologue aucune valeur provisoire et ne réécrit pas les rapports soumis.
- Missions : tableau alimenté par les listes autorisées de l’API, filtrées par agence et affectation. Chaque colonne conserve sa pagination et son total. Les actions restent celles du détail de mission.
- Projet : nouvelles permissions globales `project:read:GLOBAL` et `project:manage:GLOBAL`, uniquement pour ADMIN_FONCTIONNEL et ADMIN_IT. Les tâches ne contiennent pas de dossiers bancaires, sont stockées dans PostgreSQL et auditées ; création idempotente, révision pour empêcher les écrasements concurrents, aucun effacement automatique. Responsable sous forme de libellé libre.
- Les tâches du projet sont un nouveau périmètre demandé, distinct des missions métier P1–P5. Les deux tableaux ne partagent aucun statut ni mutation.

## D-034 — Prospect à deux lieux et synchronisation automatique

Demandé par l’utilisateur le 01/12/2026 après essai local.

- Un prospect peut être créé avec son lieu d’activité et son domicile dans la même transaction, chaque lieu ayant sa propre adresse, son quartier, sa ville et sa capture GPS ponctuelle. Un seul lieu de chaque type au sein de cette création ; au moins un lieu renseigné dans l’interface. Aucun GPS d’un lieu n’est recopié vers l’autre. Le format historique `location` reste accepté pour ne pas casser les opérations déjà en attente ; le nouveau format est `locations`.
- Le formulaire et le lien « Prospect + » sont réservés aux profils autorisés. Un compte transverse sans droit de création n’accède plus à un formulaire qui échouerait faute d’agence. Pour OWN, seule l’agence de rattachement est proposée, jamais une agence choisie arbitrairement.
- La synchronisation ne dépend plus d’un bouton principal : saisie, retour réseau, ouverture, focus, retour au premier plan et reprise périodique (15 secondes, avec backoff des erreurs réseau). L’écran Synchro montre les confirmations et erreurs ; une opération ne devient confirmée qu’après réponse du serveur.
- Service worker personnalisé avec Background Sync lorsqu’il est supporté : traitement de la file chiffrée, vérification que la session courante appartient au propriétaire local, récupération du CSRF en mémoire, verrou Web Locks commun avec les pages et autres onglets. Aucune donnée bancaire en cache HTTP, aucun jeton longue durée dans IndexedDB/localStorage, aucune capture GPS de fond.
- Les tâches d’arrière-plan restent soumises au navigateur, au système d’exploitation et à une session valide ; aucune garantie d’envoi si le navigateur est arrêté de force, le terminal éteint ou le réseau absent. Sur navigateur non compatible, l’envoi reste automatique tant que l’application est ouverte et reprend à la réouverture.

## D-035 — Espace terrain, consultation des prêts et administration des habilitations

Demandé par l’utilisateur le 01/12/2026 avec des références visuelles.

- Accueil mobile : raccourcis carrés avec pictogrammes, visibles selon les droits effectifs ; accès à la recherche client et aux dossiers de prêts sur mobile et web.
- AGENT_TERRAIN : lecture des clients, prêts, garanties/cautions et lieux, ainsi que création des lieux, dans son agence autorisée (AGENCY). La modification des lieux reste OWN. Migration explicite des anciens droits client/read et location/create/read OWN ; aucun élargissement GLOBAL. Recherche par nom, référence ou téléphone.
- Les prêts, encours, garanties et cautions sont des références importées en lecture seule ; montants transmis en chaîne décimale, date de situation visible, aucune écriture bancaire. La consultation des prêts est auditée. Les dossiers financiers ne sont pas persistés dans le cache mobile.
- Un client existant peut recevoir plusieurs lieux dans une opération atomique et idempotente : domicile, activité, emplacement de garantie, domicile et activité de caution. Chaque lieu garde sa propre capture GPS. L’API vérifie le rattachement de chaque propriétaire au client sélectionné et à son agence ; aucune création partielle en cas de refus. Le mobile transmet par sa file chiffrée et la synchronisation automatique existante.
- Utilisateurs : recherche, création, modification des coordonnées, attribution des profils et agences, activation/désactivation et réinitialisation du mot de passe selon le périmètre autorisé. Le mot de passe provisoire n’est jamais audité et les sessions sont révoquées lors d’une réinitialisation.
- Habilitations : matrice des neuf profils applicatifs existants, groupée par domaine, motif obligatoire et révision contre les modifications concurrentes. ADMIN_IT peut modifier les droits dans le plafond métier approuvé de chaque profil, jamais un profil qu’il porte. La session recharge les permissions à chaque requête. La création de profils personnalisés n’est pas livrée : le contrat RoleCode reste fermé.
- Tableau projet : cinq colonnes, quatre indicateurs réels, recherche et filtres module/priorité/plateforme, étiquettes et vue par module. Les métriques portent sur la sélection filtrée ; aucune progression fictive. Les déplacements restent explicites par le formulaire Modifier / déplacer. La liste des tâches n’est pas un audit automatique de l’exécution du prompt Claude.

## D-036 — Modification du profil Administrateur IT

Correction demandée par l’utilisateur le 01/12/2026. Remplace l’interdiction générale de modifier son propre profil de D-035 pour ADMIN_IT uniquement : seul ce profil dispose de role:manage, l’interdiction précédente rendait sa matrice inutilisable.

Le détenteur de role:manage:GLOBAL peut modifier ADMIN_IT, y compris s’il le porte. Les cinq permissions `agency:read:AGENCY`, `user:read:AGENCY`, `user:manage:AGENCY`, `role:read:GLOBAL` et `role:manage:GLOBAL` doivent être conservées. Le serveur refuse leur retrait, les cases sont verrouillées et identifiées dans la matrice, et Tout décocher les conserve. Les plafonds métier, le motif, la révision et l’audit restent obligatoires. Aucun droit de modification des rapports métier n’est ajouté à ADMIN_IT. Les autres profils détenus par l’acteur restent protégés contre leur propre modification.

## D-037 — Administrateur IT : habilitations de tous les profils

Demande explicite de l’utilisateur le 01/12/2026 pour permettre à l’IT d’organiser les formations et d’accompagner les utilisateurs. Remplace la restriction historique du §5.2 et des garde-fous documentés interdisant à ADMIN_IT les opérations sur les rapports métier.

ADMIN_IT reçoit l’union de toutes les permissions des huit autres profils, complétée par les droits d’administration IT. Pour les opérations OWN, une permission AGENCY est également accordée afin qu’un compte transverse sans agence de rattachement puisse exercer dans ses agences explicitement attribuées. Le catalogue compte 84 permissions IT. Aucun GLOBAL n’est ajouté à une ressource d’agence, aucun périmètre utilisateur n’est élargi automatiquement.

Migration additive des permissions et associations du rôle existant ; aucun seed ni effacement de DEMO. Les opérations métier restent soumises à leurs états, à l’affectation nécessaire pour exécuter une mission, au gel des rapports soumis, à l’interdiction de se contre-vérifier et au journal d’audit. Les permissions IT restent configurables, avec les cinq droits essentiels conservés selon D-036. Les nouvelles permissions prennent effet à la requête suivante ; l’interface recharge ses menus après actualisation ou reconnexion.

## D-038 — Suivi des missions et suivi du portefeuille

Demande utilisateur du 01/12/2026.

- Les intitulés deviennent « Suivi des missions » et « Tableau de bord du projet », dans les menus et les pages, sans casser les adresses existantes.
- Le suivi des missions adopte les cartes d’indicateurs, filtres et cinq colonnes colorées du tableau projet. Les statuts restent ceux du métier : À organiser (brouillon, planifiée, déclarée, reportée), Affectées/acceptées, En cours, À valider, Clôturées/annulées. Chaque carte affiche son statut exact ; annuler ne compte jamais comme clôturer. La progression est clôturées / total hors annulations, ou non calculable si ce total est nul. Compteurs et cartes utilisent les mêmes filtres de recherche, agence, domaine et priorité, et chaque colonne reste paginée.
- « Suivi du portefeuille » ouvre une consultation des crédits sur web et mobile. Liste par crédit avec client et agence, référence source, statut, encours décimal, retard et date de situation ; filtres par recherche client/référence/téléphone, agence, retard et statut sur le web. Les agrégats web portent uniquement sur la sélection autorisée. Le mobile propose recherche et retard, sans cache persistant des données financières.
- Chaque fiche crédit montre uniquement les garanties et cautions rattachées à ce crédit, leurs descriptions et localisations accessibles, avec statut de vérification et précision GPS. Les positions peuvent être visualisées sur une carte web OpenStreetMap à la demande, avec repli si le fond de carte échoue ; liens de carte disponibles aussi sur mobile. Un lieu sans GPS reste consultable sous forme d’adresse, sans point inventé.
- API `/portfolio/loans`, `/portfolio/stats`, `/portfolio/loans/:id` : permission client/read ET loan/read, intersection des portées et agences attribuées. Les garanties/cautions et leurs lieux restent soumis à leurs droits de lecture. Références bancaires en lecture seule, montants en Decimal/chaînes, réponses privées sans cache HTTP, consultations et agrégats financiers audités. Le détail réutilise la sérialisation sécurisée des prêts du client avec filtre explicite du crédit demandé.
- Les données restent celles du modèle de référence importé. Aucun échéancier bancaire, statut de mainlevée ou montant de garantie absent du modèle n’est inventé.

## D-039 — Retours de recette du 02/12/2026 : habilitations, indicateurs, imports, terminaux, paramètres

Demande de l’utilisateur du 02/12/2026, plan validé le même jour. Ordre d’exécution : A → D → C → E → F.

- **A — Habilitations libres** (remplace, pour ce point, le plafond métier par profil de D-035 et D-037) : la matrice de chaque profil présente l’intégralité du catalogue des permissions (table `Permission`), et pas seulement celles du profil de référence. Toute permission du catalogue est attribuable à tout profil par le détenteur de `role:manage:GLOBAL`, avec motif obligatoire, révision anti-concurrence et audit. Les droits sortant du profil de référence (`ROLE_PERMISSIONS`) sont signalés « Hors profil de référence ». Restent inchangés : les cinq droits essentiels d’ADMIN_IT (D-036), l’interdiction de modifier un autre profil que l’on porte, et les contrôles objet par objet indépendants des permissions (périmètre d’agence, rapport soumis figé, interdiction de se contre-vérifier, affectation pour exécuter). Une permission absente du catalogue est refusée. Le seed DEMO rétablit les profils de référence.
- **B — Création web d’agents, prospects et agences** : reportée. Accord de principe sur une permission `agency:manage:GLOBAL` (ADMIN_IT) pour la création d’agence, à mettre en œuvre lorsque le lot reprendra. La saisie d’un prospect depuis le web (avec ou sans GPS) est sursise.
- **C — Indicateurs en tableau croisé** : lignes au choix (agence, agent, domaine, type de mission, semaine, mois), colonnes K01–K10, valeur avec numérateur et dénominateur. Les totaux sont recalculés sur l’ensemble, jamais additionnés (débiteurs distincts). États NON CALCULABLE / DONNÉES NON DISPONIBLES conservés, filtrage par périmètre, export CSV.
- **D — Modèles d’import** : téléchargement d’un modèle CSV et JSON par entité, généré depuis le contrat partagé, avec une ligne d’exemple fictive et la description des colonnes.
- **E — Terminaux sur le terrain** : carte de la dernière position ponctuelle connue par agent et terminal (captures existantes de visites, rapports et lieux), avec horodatages, précision et ancienneté ; au-delà d’un seuil paramétrable, la position est marquée ancienne. Aucun suivi continu ni tracé de parcours (règle 4). Consultation réservée aux profils d’encadrement (chef d’agence, superviseur, direction, ADMIN_IT), filtrée par agence et auditée.
- **F — Paramétrage** : inventaire des valeurs métier encore codées en dur, puis déplacement dans une table de paramètres modifiable dans Administration › Configurations (motif, révision, audit). Secrets et réglages techniques restent dans `.env` ; les règles non négociables ne sont pas des paramètres.

## D-040 — Bases de test toujours ancrées au jour réel

Correctif du 02/12/2026, consécutif à six échecs des tests d’indicateurs et de recouvrement (K06 = 73 au lieu de 75).

- **Cause** : `DEMO_ANCHOR_DATE` (fixée au 2026-12-01 pour la répétition, D-032) était héritée par le seed de la base de TEST, alors que les tests et les périodes par défaut de l’API se calculent depuis la date courante. Le lendemain, deux interventions du jeu pédagogique sortaient de la fenêtre glissante de 30 jours. Aucune régression du calcul : la base DEMO restait conforme (`demo:check` : 75 / 48 / 45).
- **Règle** : les seeds des bases de TEST (tests d’intégration de l’API, tests de la base, Playwright) s’ancrent toujours sur la date du jour (`runSeed({ anchor: 'today' })`) et ignorent `DEMO_ANCHOR_DATE`. Cette variable ne concerne que la base DEMO, dont la procédure reste celle de D-032.

## D-041 — Tableau croisé des indicateurs ; garanties et cautions saisies et importées

Demande de l’utilisateur du 02/12/2026. L’utilisateur a délégué les arbitrages (« valide ce qui est logique ») ; les choix ci-dessous sont soumis à son analyse du résultat.

- **Tableau croisé (lot C)** : `GET /dashboard/kpis/pivot?rows=agency|agent|domain|missionType|week|month`, mêmes filtres et même périmètre que `/dashboard/kpis`. Chaque ligne réutilise le calcul des KPI restreint au groupe ; le total est le KPI calculé sur l’ensemble des filtres, jamais une somme ni une moyenne des lignes. 100 lignes au plus. Les agents listés sont ceux ayant une activité dans la période et le périmètre (mission prévue, rapport soumis ou action échue). Semaines du lundi et mois civils à l’heure de Douala, tronqués aux bornes. Export CSV `kpi-pivot`, journalisé comme les autres exports.
- **K06 à K08 « Non ventilable »** par agent, domaine et type de mission : ces indicateurs portent sur le portefeuille d’impayés d’une agence ; répéter le chiffre de l’agence sur chaque ligne serait trompeur. Ils restent calculés par agence, par période et au total.
- **Aucune couleur de performance** dans le tableau : aucun seuil « bon / mauvais » n’est homologué.
- **Garanties et cautions (lot G, à venir)** : ajout depuis la fiche crédit (mobile et web) et import web rattaché au crédit. Les éléments saisis portent `sourceSystem = CECAW360` et la mention « Déclarée sur le terrain, non rapprochée du système bancaire » ; aucune fusion automatique avec les références importées ; aucune écriture vers les systèmes bancaires. Permission `guarantee:create:AGENCY` pour AGENT_TERRAIN, SUPERVISEUR, CHEF_AGENCE et ADMIN_IT. Pas de valeur estimée de la garantie (donnée bancaire non définie par le modèle ; ajout possible sur décision métier). Remplace l’exclusion des garanties et cautions de l’import prévue par D-029.
- **Ordre** : C → G → E → F ; lot B toujours reporté.

## D-042 — Carte des terminaux et parcours reconstitués

Demande du 02/12/2026 : poursuivre le lot E et afficher l’itinéraire d’un agent sur une journée ou une période. Remplace l’exclusion du tracé de parcours de D-039 ; aucune collecte continue n’est ajoutée.

- Menu « Terminaux sur le terrain », `/field-map`. Dernier relevé connu par couple agent/identifiant de terminal, parmi les débuts et fins de visites et photos de preuve déjà enregistrés. Une inscription de terminal n’est associée qu’en cas de correspondance exacte ; un terminal non identifié n’est jamais déduit d’un autre appareil de l’agent.
- Sélection d’agent indépendante de la fenêtre des dernières positions, jours inclus à l’heure de Douala, raccourcis Aujourd’hui/Hier/7 jours. Le filtre agence s’applique aussi au parcours. Période bornée à 31 jours et réponse à 2 000 relevés, avec signalement de troncature. Les lignes relient les relevés chronologiques à vol d’oiseau ; elles ne prouvent pas la route empruntée ni les positions entre deux relevés. Heure du terminal, réception serveur, source, précision et ancienneté consultables ; liste conservée si le fond cartographique est indisponible.
- `field_position:read:AGENCY`, attribuée par défaut à SUPERVISEUR, CHEF_AGENCE, DIRECTION_GENERALE et ADMIN_IT ; le catalogue reste administrable conformément à D-039. Filtrage des missions sources par les agences autorisées, réponses privées sans cache et consultations auditées. Aucun GPS de fond, aucune modification des rapports ni de leurs preuves.

## D-043 — Paramètres métier globaux et révisions

Lot F du plan D-039. Les paramètres restent globaux, conformément au périmètre de l’administration existante.

- Inventaire : `docs/business/PARAMETRES_METIER.md`. Les huit seuils existants restent configurables ; ajout de la période d’analyse par défaut (30 jours, bornée à 1–366) et de la fenêtre des dernières positions (7 jours, bornée à 1–31). Ils sont lus par les services, sans valeurs fictives substituées aux indicateurs.
- Les indicateurs, le recouvrement et leurs exports partagent la période configurée lorsqu’aucune période explicite n’est fournie. Les formulaires de tableaux de bord proposent cette période depuis les paramètres. Un choix explicite de l’utilisateur reste prioritaire.
- Chaque `ThresholdSetting` possède une révision. La modification exige valeur et révision attendues, motif et habilitation ; transaction, verrou et audit. Une valeur revenue à son ancien état ne rend pas valide une ancienne révision. Les valeurs et rapports existants ne sont pas réécrits par les migrations.
- Les secrets, paramètres de connexion, limites techniques et règles d’intégrité ne sont pas rendus modifiables dans cet écran. Les valeurs de démonstration restent indiquées provisoires.

## D-044 — Reprise et réalisation du lot B

Demandée le 02/12/2026 après le lot E. Le report de D-039 et D-041 est levé.

- Création web d’un agent depuis `/agents/new`, avec profil terrain présélectionné, agence de rattachement et agences autorisées. Réutilisation du service de comptes, des validations et du mot de passe provisoire à affichage unique ; aucune nouvelle méthode d’authentification.
- Création web de prospect depuis `/prospects/new`, avec ou sans GPS et deux adresses distinctes (activité/domicile). Captures ponctuelles séparées et facultatives, création atomique et clé d’idempotence stable en cas de reprise. Consultation depuis `/prospects/:id` et depuis la liste. Les contrôles de périmètre restent ceux de l’API terrain.
- Création d’agence depuis Administration › Agences, dans une région active existante. Permission dédiée `agency:manage:GLOBAL` accordée par défaut à ADMIN_IT : exception limitée à la création d’un objet qui n’a pas encore de périmètre. Elle n’accorde jamais une lecture globale des agences, clients ou dossiers. Les autres droits d’agence restent OWN/AGENCY.
- Création d’agence et attribution au seul créateur du nouveau périmètre dans la même transaction, motif obligatoire et deux événements d’audit. Les accès des autres utilisateurs restent explicitement attribués. Code agence unique, région contrôlée, CSRF et idempotence ; un rejeu ne crée pas de deuxième agence.

## D-045 — Aide contextuelle sur les pages web et mobiles

Demande utilisateur du 02/12/2026, d’après une référence de fenêtre d’aide avec recherche et pages liées.

- Bulle « Aide » permanente, y compris sur la connexion, ouvrant le guide de la page affichée. Le catalogue local contient 42 guides et couvre les routes livrées, dont les créations et fiches détaillées. Les routes fixes de création et de suivi sont distinguées des routes à identifiant.
- Fenêtre avec résumé, recherche, chemin d’accès, orientations, points à retenir puis liens vers les pages liées. Recherche par mots, insensible aux accents et à la casse, sans envoi à un service externe. Les fiches dynamiques renvoient vers des listes réelles lorsqu’aucun identifiant lié ne peut être déduit de la page.
- Guides et liens filtrés par plateforme, état de connexion et habilitations du compte. Cette présentation ne remplace pas les contrôles API. Le catalogue n’intègre aucune donnée client, aucun secret et aucune recherche métier.
- Fermeture par la croix, Échap ou le fond ; navigation Tab/Shift+Tab contenue dans la modale et retour au déclencheur. Ouverture sans effacer la saisie de la page. Sur mobile, la bulle est placée au-dessus du menu et la fenêtre s’adapte au petit écran.
- Les liens utilisent les routeurs de chaque application et le contexte est remis à jour après navigation. L’aide déjà chargée reste consultable hors réseau sur mobile. Aucun bouton de signalement factice et aucun envoi de message à un tiers ne sont ajoutés.

## D-046 — Grille de supervision des sorties Épargne mobile

Demande utilisateur dans le suivi des tâches du tableau de bord, après validation du flux existant `MOBILE_SAVINGS_SUPERVISION`.

- La sélection de clients de la mission constitue la population ciblée. Chaque client conserve un résultat distinct : `CHECKED`, `ABSENT` ou sans résultat (`NON VISITÉ`). Une absence ne signifie jamais qu’un client n’a pas été visité.
- La version 3 de `FORM_MOBILE_SAVINGS_CONTROL` ajoute le compteur non visité ; elle est attachée seulement aux missions comportant des clients ciblés. Les sorties sans grille (missions historiques non démarrées et sorties spontanées) restent en v2. Les effectifs ciblé, contrôlé, absent et non visité sont calculés depuis les lignes `SupervisionStop`, affichés sans saisie manuelle et vérifiés côté API avant soumission. Les motifs d’absence concernent les clients marqués absents ; anomalies et recommandations restent des constats rédigés par le superviseur.
- Toute réponse de passage porte une clé `Idempotency-Key`, conserve l’heure du terminal, de réception et de synchronisation ainsi que l’indicateur hors connexion, et génère un événement d’audit. Un résultat déjà enregistré ne peut pas être remplacé par un résultat différent.
- Les versions 1 et 2 ainsi que les rapports déjà soumis restent inchangés. La lecture et l’écriture des passages restent limitées à l’agent affecté et au périmètre de son agence. Aucune qualification automatique de fraude n’est ajoutée.

## D-047 — Repères provisoires des sorties des superviseurs

Demande utilisateur dans le suivi des tâches du tableau de bord. Les valeurs d’objectif présentes dans l’écran sont provisoires et ne constituent pas une règle métier homologuée.

- À titre de démonstration seulement, l’écran affiche les repères de 8 sorties par mois et 96 par année, ainsi qu’un décompte séparé des journées du mardi ou du jeudi. Ces repères ne déclenchent ni contrôle, ni alerte, ni décision sur un collaborateur.
- Le calcul de démonstration compte au plus une sortie par superviseur et par date locale de début de visite (`Africa/Douala`) lorsqu’un rapport `MOBILE_SAVINGS_SUPERVISION` est soumis. Le mois sélectionné est affiché séparément du total de l’année civile ; le mardi/jeudi ne concerne que le mois sélectionné.
- Les repères et le décompte des jours sont centralisés dans `packages/shared`. Leur emploi opérationnel attend une validation métier explicite ; ils ne sont pas présentés comme des objectifs officiels.

## D-048 — Synthèse mensuelle des KPI à l’écran

Demande utilisateur dans le suivi des tâches du tableau de bord ; périmètre confirmé le 2026-12-04.

- La vue « Rapport mensuel » réutilise exclusivement K01–K10 et leur API existante. Elle ne crée ni indicateur, ni snapshot de rapport, ni export PDF/CSV.
- Le mois civil est sélectionné par l’utilisateur ; ses bornes sont calculées en heure locale `Africa/Douala` (début inclus, début du mois suivant exclu). Les filtres existants et le périmètre d’agence appliqué par l’API restent actifs.
- Les états « DONNÉES NON DISPONIBLES » et « NON CALCULABLE », les formules, sources, numérateurs et dénominateurs restent ceux des KPI existants.
