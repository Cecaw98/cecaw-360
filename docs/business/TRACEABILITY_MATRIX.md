# Matrice de traçabilité — exigences F-001 à F-024

États autorisés : NOT_STARTED · IN_PROGRESS · IMPLEMENTED · TESTED · BLOCKED.
TESTED exige des tests automatisés verts. Dernière mise à jour : **clôture de l'étape 1 (27/11/2026)**.

| ID | Exigence | Module | Fichiers principaux | Routes API | Tests | État |
|---|---|---|---|---|---|---|
| F-001 | Créer une mission (type, cible, agence, agent, objet, date, priorité, lieu) | 1 Planification | schéma `Mission`, `MissionType` ; `packages/shared/src/workflows/mission.ts` | — | `mission.test.ts` (transitions uniquement) | NOT_STARTED |
| F-002 | Affecter / réaffecter avec historique | 1 Planification | schéma `MissionAssignment`, `MissionStatusHistory` (+ trigger append-only) | — | — | NOT_STARTED |
| F-003 | Sortie spontanée autorisée | 1 Planification | statut `DECLARED`, `MissionType.spontaneousAllowed`, permission `mission:create_spontaneous` | — | — | NOT_STARTED |
| F-004 | Calendrier (prévues, réalisées, reportées, annulées, en retard) | 1 Planification | `isMissionLate` (shared) | — | `mission.test.ts` (calcul du retard) | NOT_STARTED |
| F-005 | Signaler les missions redondantes | 1 Planification | `DUPLICATE_WINDOW_DAYS` (D-010), `Mission.duplicateJustification` | — | — | NOT_STARTED |
| F-006 | Compte rendu horodaté et géolocalisé | 2 Exécution | schéma `Visit`, `Report` (3 horodatages) | — | — | NOT_STARTED |
| F-007 | Formulaires adaptés au type de mission | 2 Exécution | schéma `FormTemplate` (code + version) | — | — | NOT_STARTED |
| F-008 | Brouillon sauvegardé et repris | 2 Exécution | — | — | — | NOT_STARTED |
| F-009 | Soumettre et figer le rapport | 2 Exécution | trigger `report_frozen_after_submission`, `ReportVersion` append-only | — | `database.test.ts` (refus de modification et de suppression en base) | IN_PROGRESS |
| F-010 | Corrections par addenda historisés | 2 Exécution | schéma `ReportAddendum` (append-only) | — | `database.test.ts` (version non modifiable) | NOT_STARTED |
| F-011 | Compte rendu imprimable / PDF | 2 Exécution | — | — | — | NOT_STARTED |
| F-012 | Qualifier les circonstances de la saisie | 2 Exécution | enum `GpsCoherenceStatus`, seuils provisoires (shared) | — | — | NOT_STARTED |
| F-013 | Localisations avec historique | 2 Exécution | schéma `Location` (agence validée), `LocationHistory` (append-only) ; seed des lieux | — | `database.test.ts` (agence du lieu = agence du propriétaire) | NOT_STARTED |
| F-014 | Contre-vérification indépendante | 3 Vérification | schéma `CounterVerification` | — | — | NOT_STARTED |
| F-015 | Comparer les constats | 3 Vérification | schéma `VerificationDiscrepancy`, enum `DiscrepancyKind` | — | — | NOT_STARTED |
| F-016 | Action consécutive à une mission | 3 Vérification | schéma `FollowUpAction`, `FollowUpActionEvent` | — | — | NOT_STARTED |
| F-017 | Échéances, relances, escalades | 3 Vérification | — | — | — | NOT_STARTED |
| F-018 | Tentative ≠ contact effectif | 3 Vérification | `Visit.contactAttempted` / `contactEffective` | — | — | NOT_STARTED |
| F-019 | Promesse sans déclarer de paiement | 3 Vérification | schéma `PaymentPromise` (résultat de vérification seulement, D-002) | — | — | NOT_STARTED |
| F-020 | Couverture du portefeuille en impayé | 3 Vérification | schéma `DebtorSnapshot` (unique snapshot + crédit) | — | — | NOT_STARTED |
| F-021 | Recherche transversale | 4 Pilotage | — | — | — | NOT_STARTED |
| F-022 | Tableaux de bord consolidés | 4 Pilotage | — | — | — | NOT_STARTED |
| F-023 | Gestion administrative des rôles, agences et référentiels | 4 Pilotage | `packages/shared/src/permissions`, seed organisation/sécurité, `apps/api/src/modules/organizations` | `GET /agencies`, `GET /agencies/:id`, `GET /zones`, `GET /users`, `GET /users/:id` | `rbac.test.ts` (12), `permissions.test.ts` (7) | IN_PROGRESS — consultation filtrée par périmètre ; pas encore d'écran ni de modification |
| F-024 | Import contrôlé des référentiels bancaires | 4 Pilotage | schéma `ImportBatch` (unicité source + entité + checksum), `ImportReject` | — | — | NOT_STARTED |

## Socle transverse (étape 1)

| Élément | Fichiers | Tests | État |
|---|---|---|---|
| Authentification (§5.3, D-008) | `apps/api/src/modules/auth/*`, `plugins/authentication.ts` | `auth.test.ts` (15), `rate-limit.test.ts` (1), E2E web/mobile (6) | TESTED |
| RBAC + périmètre d'agence (règle 1) | `policies/agency-scope.ts`, `middleware/authorize.ts`, `shared/permissions` | `rbac.test.ts`, `permissions.test.ts` | TESTED |
| Audit chaîné (§5.5) | `modules/audit/audit.service.ts`, trigger `audit_event_append_only` | `auth.test.ts` (chaîne intègre, falsification détectée), `database.test.ts` | TESTED |
| Séparation DEMO / test (règle 13) | `packages/database/src/guard.ts`, `scripts/*` | `database.test.ts` (refus PRODUCTION, refus mauvaise base) | TESTED |
| Seed déterministe et idempotent (D-012) | `packages/database/prisma/seed/*` | `database.test.ts` (idempotence), `pnpm demo:check` | TESTED |
