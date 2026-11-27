# CECAW 360 — Cahier des charges de développement

**Institution :** CECAW FINANCE S.A. (établissement de microfinance, Cameroun)
**Module :** 01 — Suivi et pilotage des activités terrain
**Version de travail :** 27 novembre 2026
**Objectif :** MVP démontrable le **17 décembre 2026**
**Devise fonctionnelle :** PLANIFIER — EXÉCUTER — VÉRIFIER — SUIVRE — PILOTER

> Document de référence de l'agent de développement. En cas de doute, ce document fait foi.
> Le MVP n'est pas une mise en production bancaire : il utilise exclusivement des données fictives ou synthétiques.

## Sommaire

1. Rôle et contexte institutionnel
2. Architecture monorepo et stack technique imposée
3. Modélisation de la base de données
4. Spécifications des quatre modules métiers
5. Sécurité, RBAC et traçabilité
6. Jeux de données de démonstration
7. Plan d'exécution séquentiel obligatoire
8. Contrats API
9. Exigences de qualité du code
10. Livrables finaux
11. Règles de travail de l'agent
12. Definition of Done — MVP

---

## Rôle de l'agent

L'agent agit comme Architecte logiciel senior, Lead developer full-stack, Ingénieur DevSecOps et Technical Product Owner expérimenté dans les plateformes institutionnelles pour établissements financiers.

Il conçoit, développe, intègre, teste et documente réellement l'application dans le dépôt. Il ne se limite pas à des recommandations, maquettes statiques ou exemples de code.

Livrable attendu : un monorepo fonctionnel et reproductible comprenant :

- une application web de supervision et de pilotage ;
- une application mobile-first destinée aux agents terrain ;
- une API métier centralisée et sécurisée ;
- une base PostgreSQL structurée ;
- un système d'authentification et d'habilitations ;
- un moteur de planification des missions ;
- un moteur de réalisation des visites ;
- un système de comptes rendus et de contre-vérification ;
- un dispositif de suivi des engagements et des actions ;
- des tableaux de bord et exports ;
- un système d'import contrôlé des référentiels bancaires ;
- des données fictives de démonstration ;
- des tests automatisés et une documentation technique.

---

## 1. Rôle et contexte institutionnel

### 1.1. Identité du projet

- **Institution :** CECAW FINANCE S.A., établissement de microfinance au Cameroun.
- **Produit :** CECAW 360.
- **Module initial :** Module 01 — Suivi et pilotage des activités terrain.
- **Nature :** application institutionnelle interne appartenant à CECAW FINANCE S.A.
- **Modèle économique :** aucun modèle SaaS, aucune gestion d'abonnements clients, aucune fonctionnalité multi-tenant commerciale.
- La plateforme doit être maîtrisée par CECAW : code source, documentation, données, configurations, moyens de déploiement et capacités de maintenance.
- **Échéance prioritaire :** 17 décembre 2026, démonstration officielle.

### 1.2. Problématique métier officielle

- **P1** — Manque de visibilité sur les sorties prévues et réellement effectuées.
- **P2** — Difficulté à vérifier les visites et leurs résultats.
- **P3** — Comptes rendus tardifs et rédaction supplémentaire au retour du terrain.
- **P4** — Informations dispersées et difficilement accessibles à la hiérarchie.
- **P5** — Suivi insuffisant des engagements et des actions à poursuivre.

Toute fonctionnalité implémentée doit contribuer à résoudre au moins l'un de ces cinq problèmes.

### 1.3. Objectif général

Construire une plateforme permettant :

- la programmation et l'affectation des activités terrain ;
- la déclaration des interventions spontanées autorisées ;
- l'exécution des missions par les agents ;
- l'enregistrement ponctuel des positions GPS ;
- la saisie immédiate des comptes rendus sur téléphone ;
- la conservation des photos et observations autorisées ;
- la génération automatique de rapports ;
- la vérification des visites et de leurs résultats ;
- la réalisation de contre-visites indépendantes ;
- la centralisation des informations terrain ;
- le suivi des recommandations, engagements et échéances ;
- la production de tableaux de bord ;
- la consultation des résultats par la hiérarchie.

**L'application ne doit jamais devenir un système de surveillance GPS continue des salariés.**

### 1.4. Domaines métiers concernés

- **PROSPECTION :** prospects, campagnes, zones commerciales, prises de contact, qualification et relances.
- **CRÉDIT :** enquêtes terrain, localisation des domiciles et activités, visites après décaissement, vérification des informations.
- **RECOUVREMENT :** descentes chez les débiteurs, tentatives de contact, contacts effectifs, promesses de paiement et relances.
- **GARANTIES :** localisation des biens, domiciles des cautions, garanties mobilières et immobilières, vérification des lieux.
- **ÉPARGNE MOBILE :** missions de supervision, vérification des clients, contrôle des collecteurs, anomalies et recommandations.
- **CONTRÔLE :** missions de supervision et de contre-vérification, comparaison des constats et suivi des anomalies.

Tous les domaines réutilisent **le même moteur de missions**. Ne pas développer six applications indépendantes.

### 1.5. Limites du premier module (hors MVP)

Ne pas développer dans le MVP :

- un logiciel bancaire complet ;
- la comptabilité des comptes clients ;
- le décaissement de crédits ;
- les paiements ou encaissements ;
- la collecte d'espèces ;
- la gestion complète des contrats de crédit ;
- la préparation automatique des conventions ;
- la gestion avancée des inventaires de stocks ;
- l'émission automatique de lettres de relance juridiquement opposables ;
- la gestion avancée des rendez-vous ;
- une intégration bancaire en écriture ;
- une gestion commerciale SaaS ;
- le module informatique GLPI.

Ces fonctionnalités sont des extensions éventuelles et ne doivent pas retarder le MVP. Des interfaces d'extension et points d'intégration documentés sont autorisés, mais pas des fonctionnalités fictivement déclarées comme terminées.

### 1.6. Systèmes de référence

- **CLOUDBANK** pour les clients classiques.
- **AUXOBANK** pour l'Épargne mobile et la collecte journalière.
- **GLPI** pour les tickets et interventions informatiques.

Les deux systèmes bancaires restent maîtres de leurs informations financières. CECAW 360 importe des extractions contrôlées sans jamais modifier leurs écritures.

Pour le MVP : fichiers CSV/JSON fictifs respectant un contrat de données documenté. **Ne pas inventer les véritables noms de tables ou de colonnes de CLOUDBANK et AUXOBANK.**

### 1.7. Objectif de démonstration (17 décembre 2026)

1. Création et géolocalisation d'un prospect.
2. Planification puis exécution d'une mission terrain.
3. Saisie et soumission d'un rapport géolocalisé.
4. Contre-vérification indépendante par un superviseur.
5. Mission de recouvrement avec promesse de paiement.
6. Consultation des actions à poursuivre.
7. Tableau de bord général.
8. Tableau de bord de couverture des débiteurs.

Le scénario doit fonctionner de bout en bout, avec des données fictives cohérentes.

---

## 2. Architecture monorepo et stack technique imposée

### 2.1. Principes d'architecture

- Monorepo TypeScript, pnpm workspaces, Turborepo.
- PostgreSQL, Prisma ORM.
- API REST centralisée, validation Zod.
- Architecture modulaire, contrôle d'accès systématique.
- Documentation OpenAPI, tests automatisés.
- Conteneurisation Docker, séparation des environnements.
- Aucun secret dans le code source.

L'application doit être simple à maintenir par la Division Informatique de CECAW. Éviter une architecture microservices inutilement complexe : **backend modulaire unique**.

### 2.2. Stack web — `apps/web`

Next.js (App Router), TypeScript strict, Tailwind CSS, shadcn/ui, Lucide Icons, TanStack Query, React Hook Form, Zod, Recharts, cartographie Leaflet + OpenStreetMap (avec attribution conforme), impression et export PDF.

Utilisateurs : chefs d'agence, superviseurs, Département Exploitation, contrôleurs, Direction générale, administrateurs fonctionnels.

### 2.3. Stack mobile — `apps/mobile`

React, TypeScript, Vite, Tailwind CSS, Vite PWA Plugin, Workbox, IndexedDB avec Dexie, React Hook Form, Zod, TanStack Query, API Geolocation du navigateur, API appareil photo ou input capture, interface tactile mobile-first.

La PWA doit être : responsive ; installable sur Android lorsque le navigateur le permet ; optimisée pour les smartphones modestes ; utilisable avec connexion dégradée ; capable de conserver localement les brouillons ; capable de synchroniser après rétablissement du réseau.

Prévoir une abstraction des capacités du terminal pour faciliter une migration future vers Expo/React Native. Ne pas prétendre à un fonctionnement natif complet si la plateforme web ne le permet pas.

### 2.4. Stack backend — `apps/api`

Node.js LTS supporté, TypeScript strict, Fastify, Prisma Client, Zod, Swagger/OpenAPI, identités nominatives, JWT courte durée, jetons de renouvellement révocables stockés de manière sûre, hashage Argon2id, rate limiting, journalisation structurée, gestion centralisée des erreurs, contrôles RBAC au niveau des endpoints et des données.

Architecture interne : `routes/`, `controllers/`, `services/`, `repositories/`, `policies/`, `middleware/`, `validators/`, `events/`, `jobs/`. **Séparer systématiquement les contrôleurs des règles métier.**

### 2.5. Structure du monorepo à initialiser

```
cecaw-360/
├── apps/
│   ├── web/
│   │   ├── src/{app,components,features,hooks,lib,styles}/
│   │   ├── public/
│   │   ├── package.json
│   │   └── next.config.ts
│   ├── mobile/
│   │   ├── src/{app,components,features,hooks,offline,services,styles}/
│   │   ├── public/
│   │   ├── package.json
│   │   └── vite.config.ts
│   └── api/
│       ├── src/
│       │   ├── modules/
│       │   │   ├── auth/  users/  organizations/  clients/  prospects/
│       │   │   ├── loans/  guarantees/  locations/  missions/  visits/
│       │   │   ├── reports/  verifications/  actions/  recovery/
│       │   │   └── dashboards/  imports/  audit/
│       │   ├── middleware/  policies/  plugins/  lib/
│       │   └── server.ts
│       └── package.json
├── packages/
│   ├── database/
│   │   ├── prisma/{schema.prisma, migrations/, seed.ts}
│   │   ├── src/
│   │   └── package.json
│   ├── shared/
│   │   ├── src/{types,schemas,enums,constants,permissions,workflows,kpis,utils}/
│   │   └── package.json
│   ├── ui/
│   │   ├── src/{components,tokens,styles}/
│   │   └── package.json
│   └── config/{eslint,typescript,prettier}/
├── infrastructure/{docker,scripts,monitoring}/
├── docs/{architecture,api,database,business,security,deployment,demo,testing}/
├── tests/{e2e,fixtures}/
├── .env.example
├── .gitignore
├── docker-compose.yml
├── pnpm-workspace.yaml
├── turbo.json
├── package.json
├── README.md
└── LICENSES.md
```

Des fichiers internes peuvent être ajoutés si nécessaire.

### 2.6. Commandes attendues

```
pnpm install
pnpm dev
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm db:migrate
pnpm db:seed
pnpm db:reset:demo
pnpm demo:check
```

`pnpm dev` lance les services nécessaires en local. Ports cohérents et documentés, utilisés seulement après vérification de leur disponibilité :

| Service | Port |
|---|---|
| Web | localhost:3000 |
| Mobile PWA | localhost:3001 |
| API | localhost:4000 |
| PostgreSQL | localhost:5432 |

### 2.7. Design system institutionnel

Style : professionnel, institutionnel, moderne, sobre, adapté à un établissement financier, lisible sur écran et sur téléphone.

Palette de travail (à remplacer par les valeurs officielles si fournies — **ne pas prétendre que ce sont les références officielles avant confirmation**) :

```css
--cecaw-blue-900: #102B70;
--cecaw-blue-700: #2453A6;
--cecaw-yellow:   #F2D500;
--cecaw-magenta:  #D51C83;
--cecaw-white:    #FFFFFF;
--cecaw-gray-100: #F3F5F8;
--cecaw-gray-700: #485467;
```

Utiliser principalement le bleu institutionnel et le jaune ; le magenta est réservé aux accents si le logo officiel le justifie.

Prévoir : navigation latérale web ; barre supérieure ; logo CECAW sous forme d'emplacement remplaçable ; pages aérées ; tableaux lisibles ; filtres ; cartes KPI ; badges de statut ; formulaires accessibles ; messages d'erreur explicites ; confirmation des actions sensibles ; états vides ; états de chargement ; interface française par défaut ; structure permettant l'anglais ultérieurement.

**Ne pas créer de faux logo officiel** : prévoir simplement l'import du fichier fourni par CECAW.

---

## 3. Modélisation de la base de données

### 3.1. Principes généraux

- Prisma + PostgreSQL.
- Toutes les entités principales possèdent : `id` UUID, `createdAt`, `updatedAt` (si pertinent), `createdById` (si pertinent), `archivedAt` (si archivage fonctionnel autorisé).
- Les identifiants bancaires externes ne remplacent jamais les identifiants internes.
- Pour toute donnée issue d'un SIG, conserver : `sourceSystem`, `sourceRecordId`, `sourceSnapshotAt`, `importBatchId`.
- Relations explicites, index et contraintes d'unicité.
- **Jamais de cascade destructive** sur rapports, preuves, événements d'audit ou historiques soumis.
- Montants financiers en **Decimal**, jamais en float.
- Dates stockées en **UTC**, heures locales affichées en **Africa/Douala**.

### 3.2. Organisation

- **Region** : id, code, name, active.
- **Agency** : id, code, name, regionId, address, active.
- **Zone** : id, name, agencyId, description, polygonGeoJson (optionnel).

### 3.3. Utilisateurs et habilitations

- **User** : id, employeeCode, firstName, lastName, email, phone, passwordHash, active, agencyId, supervisorId, lastLoginAt, passwordChangedAt.
- **Role** : id, code, name, description.
- **Permission** : id, resource, action, scope.
- **UserRole** : userId, roleId, assignedAt, assignedById.
- **RolePermission** : roleId, permissionId.
- **UserAgencyScope** : userId, agencyId, validFrom, validTo.
- **RefreshSession** : id, userId, tokenHash, expiresAt, revokedAt, deviceId.
- **DeviceRegistration** : id, userId, deviceName, platform, lastSeenAt, revokedAt.

Les droits sont contrôlés côté API. **Un rôle ne doit pas suffire pour autoriser l'accès à toutes les agences.**

### 3.4. Clients et prospects

- **ClientReference** : id, sourceSystem, sourceClientId, agencyId, displayName, clientType, phone, status, sourceSnapshotAt, importBatchId. Contrainte unique `(sourceSystem, sourceClientId)`.
- **Prospect** : id, firstName, lastName, businessName, phone, activity, interest, qualification, agencyId, assignedAgentId, status, convertedClientId (nullable), convertedAt (nullable).
- **ProspectStatus** : NEW, CONTACTED, HOT, WARM, COLD, CONVERTED, CLOSED.
  Un prospect converti conserve son identifiant initial et son historique.
- **ClientCrossReference** : id, clientId, sourceSystem, externalClientId, matchStatus, validatedById, validatedAt.
  **Interdire les fusions automatiques incertaines** entre clients CLOUDBANK et AUXOBANK.

### 3.5. Crédits, impayés et garanties

- **LoanReference** : id, clientId, sourceSystem, sourceLoanId, agencyId, outstandingBalance, loanStatus, daysPastDue, snapshotAt, importBatchId.
- **DebtorSnapshot** : id, snapshotDate, clientId, loanId, overdueAmount, daysPastDue, classification, sourceSystem, importBatchId.
  Un débiteur peut posséder plusieurs crédits : **le nombre de débiteurs uniques ne doit pas être confondu avec le nombre de crédits.**
- **GuaranteeReference** : id, sourceSystem, sourceGuaranteeId, loanId, ownerClientId (nullable), guaranteeType, description, addressText, snapshotAt, importBatchId.
- **GuarantorReference** : id, sourceSystem, sourceGuarantorId, loanId, name, phone, description, importBatchId.

### 3.6. Lieux et localisations

- **Location** : id, ownerType, ownerId, locationType, description, addressText, neighborhood, city, latitude, longitude, accuracyMeters, verificationStatus, verifiedAt, verifiedById, active.
- Types de lieu : HOME, BUSINESS, GUARANTEE, GUARANTOR_HOME, VISIT_SITE, OTHER.
- Statuts : DECLARED, VISITED, VERIFIED, DISPUTED, OBSOLETE.
- **LocationHistory** : id, locationId, previousLatitude, previousLongitude, newLatitude, newLongitude, accuracyMeters, reason, changedById, changedAt.

Les lieux sont rattachés proprement aux prospects, clients, garanties et cautions. En cas de modèle polymorphique, imposer une validation stricte du propriétaire et de son périmètre d'accès. **Une simple chaîne `ownerId` ne doit pas permettre d'accéder à une autre agence.**

### 3.7. Missions et tournées

- **Mission** : id, reference, missionTypeId, title, description, agencyId, zoneId (nullable), targetType, targetId, assignedToId (nullable), plannedById (nullable), scheduledStartAt, scheduledEndAt, priority, status, spontaneous, spontaneousReason (nullable), cancellationReason (nullable), postponedReason (nullable), parentMissionId (nullable), startedAt (nullable), completedAt (nullable), closedAt (nullable).
- **MissionType** : id, code, name, domain, requiresGps, requiresPhoto, requiresSupervisorReview, formTemplateId, active.
- **MissionAssignment** : id, missionId, agentId, assignedById, assignedAt, revokedAt, reason.
- **Tour** : id, agencyId, assignedAgentId, plannedDate, status, description.
- **TourStop** : id, tourId, missionId, sequence, plannedArrivalAt.

Les tournées sont des regroupements de missions, et non des opérations financières.

### 3.8. Visites et rapports

- **Visit** : id, missionId, agentId, checkInAtDevice, checkInReceivedAtServer, checkInLatitude, checkInLongitude, checkInAccuracyMeters, checkOutAtDevice, checkOutReceivedAtServer, checkOutLatitude, checkOutLongitude, checkOutAccuracyMeters, offlineFlag, deviceId, visitOutcome.
- **Report** : id, missionId, visitId, authorId, formTemplateId, formVersion, status, startedAtDevice, recordedAtDevice, submittedAtServer, syncedAtServer, verificationStatus, verificationReason, immutableHash, createdAt.
- **ReportVersion** : id, reportId, versionNumber, payloadJson, hash, createdById, createdAt, kind.
- **ReportAddendum** : id, reportId, authorId, reason, changesJson, createdAt.
- **FormTemplate** : id, code, name, missionTypeId, schemaJson, version, active.

**Ne jamais remplacer silencieusement la version du formulaire attachée à un rapport historique.**

### 3.9. Preuves et justificatifs

- **Evidence** : id, reportId, visitId, evidenceType, storageKey, originalFileName, mimeType, sizeBytes, sha256, capturedAtDevice, uploadedAtServer, latitude (nullable), longitude (nullable), accuracyMeters (nullable), uploadedById.

Fichiers dans un **stockage privé** ; seules les références sont en PostgreSQL. Pas d'URLs publiques permanentes. Politique de conservation configurable.

### 3.10. Contre-vérifications

- **CounterVerification** : id, originalMissionId, originalReportId, verificationMissionId, supervisorId, status, findingsJson, performedAt, submittedAt, conclusion.
- **VerificationDiscrepancy** : id, counterVerificationId, fieldCode, originalValueJson, verifiedValueJson, severity, comment, actionId (nullable).

La contre-vérification est **indépendante**. Un superviseur n'écrase jamais les données de l'agent initial.

### 3.11. Actions et engagements

- **FollowUpAction** : id, missionId, clientId (nullable), debtorId (nullable), assignedToId, actionType, description, dueAt, status, priority, completedAt (nullable), verifiedAt (nullable), completionEvidenceId (nullable).
- **PaymentPromise** : id, debtorClientId, loanId (nullable), sourceMissionId, declaredAmount, promisedDate, status, verifiedPaymentAmount (nullable), verifiedAt (nullable), verificationSource (nullable).

**Une promesse de paiement ne constitue jamais la preuve d'un paiement effectif.** Les statuts HONORED, PARTIAL et NOT_HONORED ne peuvent être établis automatiquement que si les paiements de référence sont disponibles et rapprochés selon une règle validée. Sinon, afficher : **À VÉRIFIER**.

### 3.12. Audit et intégrations

- **AuditEvent** : id, actorId, action, entityType, entityId, beforeJson, afterJson, reason, requestId, ipAddress, deviceId, createdAt, eventHash, previousEventHash.
- **ImportBatch** : id, sourceSystem, entityType, filename, checksum, snapshotDate, startedAt, finishedAt, importedCount, rejectedCount, status.
- **ImportReject** : id, importBatchId, rowNumber, errorCode, errorMessage, payloadJson.
- **KpiDefinition** : id, code, name, description, numeratorDefinition, denominatorDefinition, sourceDescription, refreshFrequency, active.
- **Notification** : id, recipientId, type, title, message, relatedEntityType, relatedEntityId, readAt, createdAt.

### 3.13. Intégrité et optimisation

Contraintes et index nécessaires, notamment :

- index missions par agence, agent, statut, date ;
- index rapports par mission ;
- index actions par responsable et échéance ;
- index impayés par snapshot et débiteur ;
- index imports par source et date d'arrêté ;
- unicité des IDs externes qualifiés par source ;
- unicité des clés d'idempotence.

Stratégie de migration versionnée et reproductible. **Ne jamais utiliser `prisma db push` comme mécanisme normal de production.**

---

## 4. Spécifications des quatre modules métiers

### MODULE 1 — Planification et affectation

**4.1. Objectif :** permettre aux responsables d'organiser les interventions et de visualiser leur exécution.

**4.2. Écrans**

- Web : `/dashboard`, `/planning`, `/missions`, `/missions/new`, `/missions/[id]`, `/tours`, `/agents`, `/clients`, `/prospects`, `/locations`.
- Mobile : `/today`, `/missions`, `/missions/[id]`.

**4.3. Exigences**

- **F-001** — Créer une mission avec type, cible, agence, agent, objet, date, priorité et lieu.
- **F-002** — Affecter et réaffecter une mission en conservant l'historique.
- **F-003** — Permettre la déclaration d'une sortie spontanée autorisée.
- **F-004** — Afficher un calendrier avec missions prévues, réalisées, reportées, annulées et en retard.
- **F-005** — Signaler les missions potentiellement redondantes.

**4.4. Règles métier**

Statuts de mission : DRAFT, PLANNED, DECLARED, ASSIGNED, ACCEPTED, IN_PROGRESS, REPORT_SUBMITTED, CLOSED, POSTPONED, CANCELLED.

- Transitions autorisées **centralisées dans `packages/shared`** ; transitions illégales interdites côté API.
- Toute annulation ou reprogrammation conserve son motif.
- Une mission spontanée n'attend pas nécessairement une approbation : cela dépend du type de mission et du profil.
- Contrôle des doublons **non bloquant par défaut** (ex. deux agents programmés chez le même débiteur à la même période) : alerte de coordination + justification possible.

**4.5. Critères d'acceptation**

- Un superviseur crée une mission.
- Un agent affecté la retrouve sur son mobile.
- Une mission réaffectée conserve son historique.
- Une mission annulée reste consultable.
- Le planning affiche correctement les compteurs.
- Un agent d'une autre agence ne peut pas accéder à la mission.
- Les missions spontanées suivent les permissions configurées.

### MODULE 2 — Exécution terrain et comptes rendus

**4.6. Objectif :** permettre à un agent d'effectuer son intervention et de renseigner directement les résultats depuis son téléphone.

**4.7. Parcours mobile**

1. L'agent se connecte.
2. Il accède aux missions du jour.
3. Il sélectionne une mission.
4. Il consulte le client ou prospect concerné.
5. Il visualise l'adresse et les lieux connus.
6. Il démarre la mission.
7. Il autorise une capture GPS ponctuelle.
8. Il saisit les observations.
9. Il ajoute éventuellement des photos.
10. Il enregistre un brouillon.
11. Il termine sa visite.
12. Il soumet le rapport.
13. Il reçoit un état explicite de synchronisation.

**4.8. Exigences**

- **F-006** — Saisir un compte rendu avec horodatage et géolocalisation.
- **F-007** — Utiliser des formulaires adaptés au type de mission.
- **F-008** — Permettre la sauvegarde et la reprise d'un brouillon.
- **F-009** — Soumettre et figer le rapport initial.
- **F-010** — Ajouter des corrections par addenda historisés.
- **F-011** — Produire un compte rendu imprimable ou PDF.
- **F-012** — Qualifier les circonstances de la saisie.
- **F-013** — Créer et mettre à jour les informations de localisation avec historique.

**4.9. Formulaires métiers (minimum)**

FORM_PROSPECTION, FORM_CREDIT_FIELD, FORM_POST_DISBURSEMENT, FORM_RECOVERY_VISIT, FORM_GUARANTEE_LOCATION, FORM_MOBILE_SAVINGS_CONTROL, FORM_COUNTER_VERIFICATION.

Définis par schémas Zod ou JSON Schema **versionnés**, extensibles sans modifier le moteur principal de missions.

**4.10. Champs communs de visite**

Identifiant de mission ; agent ; agence ; type de mission ; client/prospect/débiteur concerné ; adresse de référence ; date de visite ; début et fin ; heure de saisie ; heure de soumission ; heure de synchronisation ; latitude ; longitude ; précision GPS ; mode hors connexion ; résultat de la visite ; personne rencontrée ; observations ; pièces justificatives ; actions à poursuivre.

**4.11. Horodatage**

Distinguer strictement `recorded_at_device`, `received_at_server`, `sync_at_server`.
Exemple : visite terminée à 10h20, rapport saisi à 10h25, transmission au serveur à 12h10 — les trois informations sont conservées et affichées.
L'heure du terminal n'est pas une preuve absolue ; toute anomalie de cohérence est signalée.

**4.12. Géolocalisation**

- Capture : latitude, longitude, accuracyMeters, capturedAt.
- Le lieu de référence du client et la position du téléphone sont deux informations distinctes.
- Distance calculée (Haversine) lorsque le lieu de référence est vérifié et les coordonnées suffisamment précises.
- Paramètres configurables, **provisoires tant que non homologués** : `MAX_GPS_DISTANCE_METERS`, `MAX_GPS_ACCURACY_METERS`, `MAX_REPORT_DELAY_MINUTES`.
- **Ne jamais marquer automatiquement un agent comme fraudeur.**
- Statuts : ON_SITE_COHERENT, OFF_SITE_REVIEW, LATE_REPORT, GPS_UNAVAILABLE, GPS_INACCURATE, REFERENCE_UNVERIFIED, REQUIRES_REVIEW. Chaque statut est accompagné de son explication.

**4.13. Hors connexion**

Fonctionnement offline-first réaliste avec Dexie et IndexedDB :

- enregistrer les brouillons localement ;
- conserver une file de synchronisation ;
- affecter un UUID à chaque opération ;
- afficher les opérations en attente ;
- réessayer après retour du réseau ;
- éviter les duplications côté serveur ;
- prévenir l'utilisateur en cas de conflit.

États de synchronisation : LOCAL_SAVED, PENDING_SYNC, SYNCING, SYNCED, SYNC_ERROR, CONFLICT — affichés explicitement.

**Ne pas simuler un succès serveur lorsque la donnée est seulement sauvegardée localement.**

Pour les données sensibles : ne conserver localement que le minimum, chiffrer lorsque le mécanisme offre une protection appropriée, documenter les limites du stockage web (terminal partagé ou compromis). Ne pas activer l'usage de données réelles hors connexion tant que les contrôles de sécurité ne sont pas validés.

**4.14. Photos**

Caméra du téléphone lorsque disponible ; compression avant transmission (qualité suffisante pour les constats). Appliquer : limite de taille, liste MIME autorisée, validation serveur, stockage privé, contrôle des permissions, empreinte SHA-256, métadonnées pertinentes. La photo n'est pas obligatoire pour tous les types de visite.

### MODULE 3 — Vérification, contrôle et actions

**4.15. Objectif :** permettre à la hiérarchie de vérifier les interventions, contrôler les résultats, réaliser des contre-visites et suivre les actions.

**4.16. Écrans :** `/verifications`, `/verifications/[id]`, `/reports/[id]`, `/reports/[id]/compare`, `/actions`, `/actions/[id]`, `/recovery`.

**4.17. Exigences**

- **F-014** — Créer une contre-vérification indépendante.
- **F-015** — Comparer les constats du gestionnaire et du superviseur.
- **F-016** — Créer une action consécutive à une mission.
- **F-017** — Suivre les échéances, relances et escalades.
- **F-018** — Distinguer tentative de contact et contact effectif.
- **F-019** — Enregistrer une promesse de paiement sans déclarer un paiement réalisé.
- **F-020** — Mesurer la couverture du portefeuille en impayé.

**4.18. Rapports immuables**

Après soumission :

- le rapport initial n'est plus modifiable par les endpoints ordinaires ;
- les corrections sont enregistrées dans des addenda ;
- les versions historiques restent consultables ;
- chaque version possède une empreinte SHA-256 ;
- les actions sensibles sont journalisées ;
- aucun constat ne peut être supprimé silencieusement.

Une empreinte SHA-256 seule ne garantit pas une inaltérabilité juridique ou technique complète. Pour le MVP, assurer au minimum : restriction des écritures, transactions atomiques, historique append-only côté application, journal d'audit protégé, vérification des empreintes. Documenter les protections d'infrastructure supplémentaires nécessaires avant une utilisation réelle.

**4.19. Contre-vérification**

Le superviseur sélectionne une mission soumise et crée une mission de contre-vérification liée. Il renseigne ses propres informations : lieu vérifié, personne rencontrée, observations, justificatifs, date, GPS, conclusion.

Comparaison affichée : **CONSTAT INITIAL | CONSTAT SUPERVISEUR | ÉCART**, avec écarts CONCORDANT, DIVERGENT, NON_VERIFIABLE, INCOMPLET.

Le rapport initial n'est jamais écrasé. Un agent ne peut pas réaliser la contre-vérification indépendante de son propre rapport lorsque le processus exige la séparation des tâches.

**4.20. Actions et recommandations**

Une action comprend : type, description, mission d'origine, responsable, échéance, priorité, statut, historique, preuve ou motif de clôture.

Statuts : OPEN, IN_PROGRESS, COMPLETED, VERIFIED, CLOSED, OVERDUE.

Alertes : actions échues ; promesses proches de l'échéance ; rapports non transmis ; contre-visites à réaliser ; missions en retard.

**4.21. Recouvrement**

Module de suivi des interventions de recouvrement. **Il ne permet pas d'encaisser ni de modifier les soldes bancaires.**

Pour chaque débiteur : identité de référence ; agence ; référence du dossier ; situation d'impayé ; date du snapshot source ; agent responsable ; dernière action ; nombre d'actions ; dernier contact effectif ; promesses de paiement ; prochaine intervention.

**4.22. Couverture des débiteurs — RÈGLE IMPÉRATIVE**

Une visite répétée chez le même débiteur ne doit pas augmenter artificiellement le nombre de débiteurs couverts.

- **Population P** : débiteurs distincts en impayé dans le snapshot retenu.
- **Population A** : débiteurs distincts ayant eu au moins une action sur la période.
- **Population C** : débiteurs distincts effectivement contactés.

Calculs :

- Taux de couverture = |A| / |P| × 100
- Taux de contact = |C| / |P| × 100
- Débiteurs sans action = |P| − |A|

La période d'analyse des interventions est indépendante de la date du snapshot financier, mais les deux sont affichées. Ne pas mélanger les débiteurs de plusieurs dates d'arrêté sans règle explicite. Une tentative sans contact contribue à A mais pas à C. La liste des débiteurs sans action est consultable.

**4.23. Promesses de paiement**

Enregistrer : débiteur, dossier, montant promis, date promise, agent, mission, statut.

Statuts : RECORDED, DUE, PENDING_VERIFICATION, HONORED, PARTIALLY_HONORED, NOT_HONORED, DISPUTED.

Ne jamais considérer qu'une promesse est honorée sur simple déclaration d'un agent. Sans rapprochement bancaire disponible, conserver **PENDING_VERIFICATION**.

### MODULE 4 — Pilotage et reporting

**4.24. Objectif :** permettre aux responsables de consulter la situation de l'activité terrain et les actions à entreprendre.

**4.25. Écrans :** `/dashboard`, `/dashboard/agencies`, `/dashboard/agents`, `/dashboard/missions`, `/dashboard/recovery`, `/dashboard/controls`, `/reports`, `/exports`.

**4.26. Exigences**

- **F-021** — Recherche transversale des missions, personnes, lieux et actions.
- **F-022** — Tableaux de bord consolidés.
- **F-023** — Gestion administrative des rôles, agences et référentiels.
- **F-024** — Importation contrôlée des référentiels bancaires.

**4.27. KPI obligatoires**

| Code | Indicateur | Formule |
|---|---|---|
| K01 | Taux de réalisation des missions | Missions clôturées éligibles / Missions planifiées éligibles × 100 |
| K02 | Rapports transmis dans les délais | Rapports reçus dans le délai défini / Rapports attendus × 100 |
| K03 | Rapports saisis sur place | Rapports avec cohérence GPS et temporelle suffisante / Rapports éligibles avec lieu de référence vérifié × 100 |
| K04 | Taux de contre-vérification | Missions avec contre-visite / Missions éligibles à contrôle × 100 |
| K05 | Actions clôturées dans les délais | Actions clôturées dans les délais / Actions échues éligibles × 100 |
| K06 | Débiteurs avec action | Débiteurs distincts ayant reçu une action / Débiteurs distincts en impayé × 100 |
| K07 | Débiteurs contactés | Débiteurs distincts avec contact effectif / Débiteurs distincts en impayé × 100 |
| K08 | Débiteurs sans action | Nombre de débiteurs distincts du snapshot n'ayant reçu aucune action pendant la période |
| K09 | Promesses échues non honorées | Promesses échues vérifiées non honorées / Promesses échues dont le statut financier est vérifiable × 100 |
| K10 | Rapports rédigés tardivement | Rapports dont le délai fin de visite → saisie dépasse le seuil homologué / Rapports éligibles × 100 |

K09 : ne pas classer une promesse comme non honorée lorsque les données de paiement sont indisponibles.

**4.28. Qualité des indicateurs**

Chaque KPI affiche : nom, formule, période, périmètre, numérateur, dénominateur, date d'actualisation, source, état de calculabilité.

- Source manquante → **DONNÉES NON DISPONIBLES**.
- Dénominateur nul → **NON CALCULABLE**.
- **Ne jamais remplacer une donnée absente par zéro.**

**4.29. Filtres :** région, agence, agent, type de mission, période, statut, domaine métier. Les restrictions de sécurité s'appliquent aux graphiques, aux listes détaillées et aux exports.

**4.30. Tableau de bord Direction (minimum)**

Missions planifiées ; missions réalisées ; missions en retard ; rapports transmis ; rapports tardifs ; rapports nécessitant une vérification ; actions ouvertes ; actions échues ; contre-visites ; taux de couverture ; évolution de l'activité.

**4.31. Tableau de bord Recouvrement**

Total débiteurs du snapshot ; débiteurs ayant reçu une action ; débiteurs effectivement contactés ; débiteurs sans action ; promesses de paiement ; promesses échues nécessitant une vérification ; répartition par agence ; répartition par agent ; tendance sur la période.

Chaque carte KPI ouvre la liste détaillée correspondante, dans le respect des permissions.

**4.32. Exports**

Export CSV contrôlé ; rapport PDF de mission ; impression de compte rendu ; export du planning ; export des actions échues ; export des résultats par agence.

Chaque export contient : nom de l'institution, périmètre, date de production, période concernée, auteur de l'export, source des chiffres.

---

## 5. Sécurité, RBAC et traçabilité

### 5.1. Profils

AGENT_TERRAIN, SUPERVISEUR, CHEF_AGENCE, RESPONSABLE_REGIONAL, RECOUVREMENT, CONTROLE_AUDIT, DIRECTION_GENERALE, ADMIN_FONCTIONNEL, ADMIN_IT.

### 5.2. Matrice des droits

**AGENT_TERRAIN**
- Peut : voir ses missions ; consulter les clients qui lui sont affectés ; créer une mission spontanée si autorisée ; démarrer une visite ; saisir un brouillon ; soumettre un rapport ; ajouter un addendum autorisé ; déclarer une action ; consulter son propre historique.
- Ne peut pas : lire librement les dossiers d'autres agences ; modifier un rapport soumis ; valider sa propre contre-visite ; modifier les données bancaires.

**SUPERVISEUR** — Voir les missions de son périmètre ; planifier et affecter ; consulter les rapports ; créer des contre-visites ; comparer les constats ; ouvrir des actions correctives ; consulter les tableaux de bord autorisés.

**CHEF_AGENCE** — Gérer les missions de son agence ; suivre les agents ; consulter les indicateurs ; contrôler les rapports ; réaffecter selon ses habilitations.

**RESPONSABLE_REGIONAL** — Superviser les agences de son périmètre ; consulter les tableaux comparatifs ; organiser des contre-vérifications ; examiner les actions en retard.

**RECOUVREMENT** — Voir les débiteurs affectés ; programmer les descentes ; enregistrer les tentatives et contacts ; saisir les promesses ; suivre les actions ; consulter la couverture autorisée.

**CONTROLE_AUDIT** — Lire les rapports habilités ; consulter les traces ; examiner les incohérences ; effectuer les contrôles autorisés ; exporter les pièces selon mandat.

**DIRECTION_GENERALE** — Consulter les tableaux consolidés ; comparer les agences ; consulter les résultats ; accéder aux détails uniquement selon les habilitations validées.

**ADMIN_FONCTIONNEL** — Gérer les formulaires ; configurer les types de mission ; gérer certains référentiels ; gérer les seuils homologués ; consulter les configurations.

**ADMIN_IT** — Administrer l'infrastructure ; gérer les comptes techniques ; surveiller les imports ; consulter les journaux techniques ; réaliser les opérations de maintenance autorisées. **L'administrateur IT ne peut pas modifier silencieusement les rapports métier.**

### 5.3. Authentification

Comptes nominatifs ; mots de passe hashés ; sessions révocables ; expiration de session ; protection contre les tentatives répétées ; authentification renforcée des comptes privilégiés avant données réelles ; protection des cookies et jetons ; contrôles CSRF lorsque nécessaires ; validation systématique des entrées.

**Ne pas stocker de JWT longue durée dans localStorage.**

### 5.4. Séparation des données : modes DEMO et PRODUCTION

**DEMO** (activé pour la présentation) : données fictives uniquement ; indicateur visible de démonstration ; aucun contact avec un système bancaire réel ; imports de données personnelles non fictives interdits ; réinitialisable.

**PRODUCTION** : jamais activé automatiquement ; configuration séparée ; authentification et habilitations validées ; validation de sécurité ; décision formelle de mise en service.

Un simple indicateur visuel ne suffit pas : bases, variables d'environnement, secrets et déploiements **distincts**.

### 5.5. Audit

Journaliser au minimum : connexion ; échec de connexion ; création de mission ; affectation ; réaffectation ; annulation ; démarrage de visite ; soumission de rapport ; addendum ; contre-vérification ; modification de lieu ; ouverture et clôture d'action ; changement d'habilitations ; import de données ; export sensible ; action administrative privilégiée.

Chaque événement comporte : auteur, action, entité, identifiant, date serveur, résumé des modifications, motif si requis, identifiant de requête, contexte technique pertinent.

Éviter les données personnelles sensibles dans les logs techniques ordinaires.

### 5.6. Sécurité applicative

OWASP ASVS (web/API) ; OWASP MASVS pour les aspects mobiles pertinents ; validation serveur ; protection XSS ; protection CSRF selon l'architecture ; prévention de l'injection SQL ; limitation des requêtes ; vérification des pièces téléversées ; contrôle des permissions objet par objet ; chiffrement TLS ; gestion sécurisée des secrets.

**Les tests doivent prouver qu'un agent ne peut pas accéder à une mission d'une autre agence en modifiant l'URL ou l'identifiant API.**

### 5.7. Sauvegardes et exploitation

Docker Compose de développement ; variables d'environnement documentées ; health checks ; logs structurés ; migration de base ; script de sauvegarde ; script de restauration ; procédure de déploiement ; procédure de retour arrière ; documentation des dépendances.

Ne pas annoncer une disponibilité de production garantie sur la seule base du fonctionnement local.

### 5.8. Données personnelles

Préparer le produit pour une revue juridique et conformité : minimisation ; accès par besoin métier ; pas de suivi GPS continu ; captures ponctuelles ; gestion des durées de conservation ; révocation des accès ; information des utilisateurs ; protection des photos ; journalisation des accès sensibles.

Les durées précises de conservation et les formalités applicables seront homologuées par CECAW.

---

## 6. Jeux de données de démonstration

### 6.1. Objectif

Script complet `packages/database/prisma/seed.ts` remplissant la base avec des données fictives cohérentes. Toutes les informations personnelles sont synthétiques. **Aucune donnée réelle de client CECAW.**

### 6.2. Référentiels

3 régions fictives ; 6 agences (noms géographiques plausibles, sans prétendre correspondre à un inventaire officiel) ; 15 agents terrain ; 6 superviseurs ; 6 chefs d'agence ; 2 contrôleurs ; 2 utilisateurs Direction ; 2 administrateurs. Codes uniques et prévisibles.

### 6.3. Clientèle

200 clients ; 80 prospects ; 100 crédits ; 60 débiteurs distincts en impayé ; 40 garanties ; 30 cautions ; 150 localisations. Relations cohérentes : aucun crédit rattaché à un client inexistant ; une garantie rattachée à un dossier compatible.

### 6.4. Missions

Au minimum 120 missions de plusieurs types, aux statuts PLANNED, ASSIGNED, IN_PROGRESS, REPORT_SUBMITTED, CLOSED, POSTPONED, CANCELLED.

Domaines : prospection, crédit, recouvrement, localisation garantie, supervision Épargne mobile, contre-vérification.

Certaines missions : réalisées dans les délais ; en retard ; non réalisées ; annulées avec motif ; déclarées spontanément.

### 6.5. Rapports et contrôles

Rapports soumis ; brouillons ; rapports saisis sur place ; rapports tardifs ; rapports sans GPS ; rapports GPS imprécis ; rapports hors lieu ; contre-vérifications concordantes ; contre-vérifications divergentes ; actions ouvertes et échues. Chaque état est cohérent avec ses dates et ses données.

### 6.6. Jeu de recouvrement vérifiable

Scénario pédagogique exact :

- 120 débiteurs éligibles ;
- 75 débiteurs distincts avec action ;
- 48 débiteurs distincts avec contact effectif ;
- 45 débiteurs sans action.

Résultats attendus : **couverture par action 62,5 % ; taux de contact 40 % ; sans action 45.**

Ce jeu peut être distinct du portefeuille principal, mais il est clairement identifié. Les données en base doivent permettre de **recalculer exactement** ces résultats. Aucun tableau de bord avec chiffres codés en dur. Générer plusieurs interventions pour certains débiteurs afin de démontrer que les doublons ne faussent pas les KPI.

### 6.7. Utilisateurs de démonstration

Comptes pour : agent, superviseur, chef d'agence, recouvrement, contrôle, direction, administrateur. Mots de passe issus de la configuration locale ; modalités décrites dans `README_DEMO.md`. Jamais les mêmes identifiants et secrets par défaut en production.

### 6.8. Script seed

Reproductible ; idempotent si relancé ; compatible avec les migrations ; exécutable en local ; interdit en production sans autorisation explicite.

Commande de réinitialisation limitée à la base DEMO. **Avant toute suppression, vérifier explicitement que l'environnement ciblé est une base de démonstration.**

### 6.9. Scénario officiel du 17 décembre

`docs/demo/SCENARIO_17_DECEMBRE.md`, démonstration de 10 à 12 minutes :

- **Scénario 1 :** un agent enregistre un prospect et son lieu.
- **Scénario 2 :** un chef d'agence planifie une mission ; l'agent la réalise depuis la PWA.
- **Scénario 3 :** le superviseur consulte le rapport, réalise une contre-vérification indépendante ; une divergence apparaît.
- **Scénario 4 :** l'agent de recouvrement visite un débiteur, enregistre une promesse de paiement ; le tableau de bord montre les actions à suivre.
- **Conclusion :** la Direction consulte les indicateurs consolidés et la liste des missions nécessitant une intervention.

Données stables permettant de répéter exactement la démonstration.

---

## 7. Plan d'exécution séquentiel obligatoire

Exécuter les étapes dans l'ordre. Ne pas se contenter d'un plan : créer réellement les fichiers, implémenter et lancer les validations.

À chaque étape :

1. Développer.
2. Exécuter les vérifications.
3. Corriger les erreurs.
4. Vérifier les critères d'acceptation.
5. Documenter les résultats.
6. Ne passer à l'étape suivante que lorsque les vérifications nécessaires sont satisfaites.

Si une dépendance externe empêche une validation complète : documenter précisément le blocage, ne pas prétendre que le test a réussi, et ne continuer que les tâches indépendantes qui restent sûres.

### Étape 1 — Initialisation, base de données et authentification

1. Initialiser le dépôt Git.
2. Créer le monorepo pnpm/Turborepo.
3. Configurer les workspaces.
4. Initialiser les applications web, mobile et API.
5. Initialiser les packages partagés.
6. Configurer TypeScript strict, ESLint et Prettier.
7. Configurer PostgreSQL via Docker.
8. Créer le schéma Prisma complet.
9. Générer et exécuter les migrations.
10. Implémenter les référentiels d'organisation.
11. Implémenter utilisateurs, rôles et permissions.
12. Implémenter les sessions et l'authentification.
13. Implémenter les premières routes API.
14. Générer la documentation OpenAPI.
15. Créer un écran de connexion web.
16. Créer un écran de connexion mobile.
17. Ajouter les premiers tests RBAC.

**Validation obligatoire :** installation réussie ; base accessible ; migrations exécutées ; API accessible ; authentification testée ; interdiction des accès non autorisés ; typecheck réussi ; build du socle réussi.

### Étape 2 — Module planification

1. Types de mission.
2. Cycle de vie des missions.
3. Endpoints CRUD autorisés.
4. Affectations.
5. Réaffectations avec historique.
6. Missions spontanées.
7. Reports et annulations.
8. Contrôle des doublons.
9. Calendrier web.
10. Vue missions du jour.
11. Formulaires de création.
12. Filtres.
13. Permissions par agence.
14. Tests de transition.

**Validation obligatoire :** mission créée ; mission affectée ; mission visible par l'agent ; mission reprogrammée ; historique conservé ; statuts cohérents ; permissions testées.

### Étape 3 — Exécution mobile et comptes rendus

1. PWA installable.
2. Missions affectées.
3. Fiches clients.
4. Fiche prospect.
5. Lieux et localisations.
6. Démarrage d'une visite.
7. Check-in GPS.
8. Formulaires dynamiques.
9. Observations.
10. Ajout de photos.
11. Sauvegarde des brouillons.
12. IndexedDB.
13. File de synchronisation.
14. Clés d'idempotence.
15. Gestion des conflits.
16. Check-out.
17. Soumission.
18. Figer le rapport.
19. Addenda.
20. Rapport imprimable/PDF.
21. Statuts GPS et temporels.

**Validation obligatoire :** saisie sur smartphone ; GPS récupéré avec permission ; absence de GPS correctement gérée ; brouillon sauvegardé ; coupure réseau simulée ; reprise après reconnexion ; synchronisation sans doublon ; rapport soumis non modifiable ; rapport consultable par la hiérarchie ; rapport PDF généré.

### Étape 4 — Vérification, actions et tableaux de bord

1. Contre-visites.
2. Rapports indépendants.
3. Comparaison des constats.
4. Détection des écarts.
5. Actions à suivre.
6. Échéances.
7. Notifications internes.
8. Promesses de paiement.
9. Suivi des débiteurs.
10. Distinction tentative/contact.
11. Les dix KPI.
12. Tableau de bord Direction.
13. Tableau de bord Recouvrement.
14. Vues par agence et agent.
15. Filtres temporels.
16. Exports CSV/PDF.
17. Vérification des droits sur tous les agrégats.

**Validation obligatoire :** contre-visite indépendante ; rapport initial conservé ; écarts visibles ; action créée ; action échue visible ; promesse sans paiement non validée ; débiteur compté une seule fois ; KPI recalculés depuis la base ; filtrage par agence ; export conforme aux permissions.

### Étape 5 — Seed, tests, recette et livraison

1. Compléter le script seed.
2. Générer les données fictives.
3. Vérifier les relations.
4. Vérifier les calculs KPI.
5. Créer les utilisateurs de démonstration.
6. Tests unitaires (Vitest ou outillage approprié).
7. Tests d'intégration API.
8. Tests end-to-end (Playwright).
9. Tests d'accès interagences.
10. Tests d'idempotence.
11. Tests de rapports immuables.
12. Tests de contre-vérification.
13. Tests de couverture des débiteurs.
14. Tests de synchronisation.
15. Vérifications de sécurité réalisables.
16. Optimisation des écrans pour Android.
17. Vérification sur petite résolution.
18. Vérification des performances élémentaires.
19. Correction des erreurs bloquantes.
20. Documentation de déploiement.
21. Guide utilisateur.
22. Guide DBA.
23. Script de démonstration.
24. Critères de recette.
25. Rapport final de livraison.

**Tests métier indispensables**

- T01 : création et affectation de mission.
- T02 : saisie d'un rapport sur place.
- T03 : qualification d'une position GPS incertaine.
- T04 : saisie hors ligne puis synchronisation.
- T05 : refus de modification d'un rapport soumis.
- T06 : contre-vérification indépendante.
- T07 : création et suivi d'une action.
- T08 : enregistrement d'une promesse de paiement.
- T09 : absence de double comptage des débiteurs.
- T10 : recherche transversale.
- T11 : import idempotent d'une extraction fictive.
- T12 : refus d'accès interagences non autorisé.

**Tests supplémentaires :** rapport sans GPS ; rapport tardif ; mission annulée ; mission réaffectée ; promesse sans paiement confirmé ; données bancaires manquantes ; snapshot financier absent ; formulaire incomplet ; pièce trop volumineuse ; terminal sans connexion ; synchronisation répétée ; jeton révoqué ; accès à une pièce sans permission.

### Compte rendu de fin d'étape

À chaque fin d'étape, fournir : fichiers créés ; modules réalisés ; commandes exécutées ; résultats des tests ; anomalies restantes ; décisions techniques ; prochaine étape.

---

## 8. Contrats API

Routes documentées sous `/api/v1` (contrats de départ, complétables sans supprimer les capacités métier) :

```
POST   /auth/login
POST   /auth/refresh
POST   /auth/logout
GET    /auth/me

GET    /users
GET    /agencies
GET    /zones

GET    /clients
GET    /clients/:id
GET    /prospects
POST   /prospects
PATCH  /prospects/:id

GET    /locations
POST   /locations
GET    /locations/:id/history

GET    /missions
POST   /missions
GET    /missions/:id
PATCH  /missions/:id
POST   /missions/:id/assign
POST   /missions/:id/start
POST   /missions/:id/postpone
POST   /missions/:id/cancel

GET    /visits
POST   /visits
POST   /visits/:id/check-in
POST   /visits/:id/check-out

POST   /reports
GET    /reports/:id
POST   /reports/:id/submit
POST   /reports/:id/addenda
GET    /reports/:id/pdf

POST   /evidence
GET    /evidence/:id

POST   /verifications
GET    /verifications/:id
GET    /verifications/:id/compare

GET    /actions
POST   /actions
PATCH  /actions/:id

GET    /recovery/debtors
GET    /recovery/coverage
POST   /recovery/promises

GET    /dashboard/overview
GET    /dashboard/agencies
GET    /dashboard/recovery
GET    /dashboard/kpis

POST   /imports/preview
POST   /imports/execute
GET    /imports/:id
GET    /imports/:id/rejects

GET    /audit/events
```

Utiliser : pagination ; tri ; validation ; codes HTTP cohérents ; messages d'erreur structurés ; identifiants de requête ; contrôle d'accès ; `Idempotency-Key` pour les créations sensibles ; OpenAPI à jour.

---

## 9. Exigences de qualité du code

- TypeScript strict ; pas de `any` non justifié.
- Pas de règles métier dupliquées entre web et API ; schémas Zod partagés.
- Services testables ; composants réutilisables.
- Requêtes paramétrées ; transactions sur opérations critiques ; index adaptés.
- Architecture lisible ; messages utilisateur en français ; erreurs explicites.
- Pas de valeurs financières inventées ; pas de KPI codés en dur ; **pas de faux résultats de tests**.

### Matrice de traçabilité

Créer `docs/business/TRACEABILITY_MATRIX.md` associant chaque exigence **F-001 à F-024** à : son module, ses fichiers principaux, ses routes API, ses tests, son état d'implémentation.

États autorisés : NOT_STARTED, IN_PROGRESS, IMPLEMENTED, TESTED, BLOCKED.

---

## 10. Livrables finaux

1. Monorepo complet.
2. Application web fonctionnelle.
3. Application mobile PWA fonctionnelle.
4. API sécurisée.
5. Schéma PostgreSQL/Prisma.
6. Migrations.
7. Script seed.
8. Données fictives de démonstration.
9. Tests automatisés.
10. Documentation API.
11. Guide de démarrage.
12. Guide DBA.
13. Matrice de traçabilité.
14. Guide utilisateur.
15. Script de démonstration du 17 décembre.
16. Documentation des risques et limites.
17. Procédure de réinitialisation DEMO.
18. Rapport de recette.
19. Liste des fonctionnalités terminées.
20. Liste des fonctionnalités restant à développer.

Fichiers à préparer :

- `README.md`
- `README_DEMO.md`
- `docs/deployment/INSTALLATION.md`
- `docs/database/MAPPING_CLOUDBANK_AUXOBANK.md`
- `docs/security/SECURITY_NOTES.md`
- `docs/testing/RECETTE_MVP.md`
- `docs/demo/SCENARIO_17_DECEMBRE.md`
- `docs/business/TRACEABILITY_MATRIX.md`

À la fin, fournir les commandes exactes permettant à la Division Informatique CECAW de lancer la démonstration.

---

## 11. Règles de travail de l'agent

- Examiner le dépôt existant avant toute modification ; réutiliser le code fonctionnel lorsqu'il existe.
- Éviter toute destruction non nécessaire.
- Ne jamais supprimer une base sans identifier son environnement.
- Ne jamais inventer les schémas bancaires.
- Ne jamais importer de vraies données clients en mode DEMO.
- Ne jamais afficher de données sensibles dans les journaux.
- Ne jamais déclarer un module terminé sans test.
- Ne jamais dissimuler un blocage technique.
- Ne jamais remplacer une implémentation demandée par une simple maquette, sauf limite explicitement identifiée.
- Documenter les arbitrages techniques.
- Conserver les droits et données sous maîtrise CECAW.
- Ne pas ajouter de plateforme SaaS obligatoire.
- Décision technique mineure manquante → solution la plus simple, robuste et maintenable.
- Information métier essentielle manquante → paramètre configurable, valeur de démonstration explicitement identifiée, ou fonctionnalité marquée comme dépendante d'une homologation.
- **Ne pas inventer de règles bancaires réglementaires.**

---

## 12. Definition of Done — MVP

Le MVP est démontrable uniquement si :

1. L'application démarre depuis un environnement neuf documenté.
2. La base se crée et se peuple sans intervention manuelle imprévue.
3. Les utilisateurs de démonstration se connectent.
4. Les profils n'accèdent qu'aux données autorisées.
5. Un responsable crée une mission.
6. Un agent consulte sa mission sur téléphone.
7. Il réalise une visite.
8. Il enregistre un compte rendu.
9. Le GPS est capturé ou son indisponibilité correctement signalée.
10. Une coupure réseau n'entraîne pas de duplication silencieuse.
11. Le rapport soumis est figé.
12. Le superviseur le consulte.
13. Une contre-vérification indépendante est possible.
14. Les écarts sont visibles.
15. Une action de suivi est créée.
16. Une promesse de paiement est enregistrée sans être confondue avec un paiement.
17. Le tableau de bord affiche les résultats réels des données fictives.
18. Les débiteurs sont comptés une seule fois dans les indicateurs de couverture.
19. Les exports fonctionnent.
20. Les tests critiques réussissent.
21. Les limites du démonstrateur sont documentées.
22. Le scénario du 17 décembre peut être répété.

Le projet doit démontrer concrètement la réponse aux cinq problèmes officiels (P1 à P5).
