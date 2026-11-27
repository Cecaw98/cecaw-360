# Recette du MVP — CECAW 360

États : NOT_STARTED · IN_PROGRESS · PASSED · FAILED · BLOCKED. Un test n'est PASSED que s'il a été
exécuté et observé. Dernière mise à jour : **clôture de l'étape 1 (27/11/2026)**.

## Tests métier indispensables (T01 à T12)

| ID | Test | Étape | Couverture actuelle | État |
|---|---|---|---|---|
| T01 | Création et affectation de mission | 2 | Transitions de mission (`mission.test.ts`) | NOT_STARTED |
| T02 | Saisie d'un rapport sur place | 3 | — | NOT_STARTED |
| T03 | Qualification d'une position GPS incertaine | 3 | — | NOT_STARTED |
| T04 | Saisie hors ligne puis synchronisation | 3 | — | NOT_STARTED |
| T05 | Refus de modification d'un rapport soumis | 3 | Refus au niveau de la base (triggers) : `packages/database/test/database.test.ts` ; reste le refus par l'API | IN_PROGRESS |
| T06 | Contre-vérification indépendante | 4 | — | NOT_STARTED |
| T07 | Création et suivi d'une action | 4 | — | NOT_STARTED |
| T08 | Enregistrement d'une promesse de paiement | 4 | — | NOT_STARTED |
| T09 | Absence de double comptage des débiteurs | 4 | — | NOT_STARTED |
| T10 | Recherche transversale | 4 | — | NOT_STARTED |
| T11 | Import idempotent d'une extraction fictive | 4 | Contrainte d'unicité `ImportBatch` (source, entité, checksum) | NOT_STARTED |
| T12 | Refus d'accès interagences non autorisé | 1 → 2 | Agences, zones, utilisateurs : `apps/api/test/rbac.test.ts` (identifiant modifié dans l'URL → 404, filtre d'agence étrangère → vide, périmètre expiré → 404). Reste : missions (étape 2), rapports, KPI, exports | IN_PROGRESS |

## Tests supplémentaires

| Test | Couverture | État |
|---|---|---|
| Jeton révoqué | `auth.test.ts` : jeton d'accès refusé après déconnexion ; réutilisation d'un jeton de renouvellement → famille révoquée | PASSED |
| Terminal sans connexion | E2E mobile : connexion désactivée et message « hors connexion » | PASSED (écran de connexion uniquement) |
| Rapport sans GPS, rapport tardif, mission annulée, mission réaffectée, promesse sans paiement confirmé, données bancaires manquantes, snapshot financier absent, formulaire incomplet, pièce trop volumineuse, synchronisation répétée, accès à une pièce sans permission | — | NOT_STARTED |
