---
name: cecaw-kpi
description: Implémenter ou corriger un indicateur K01 à K10 de CECAW 360 : définition, calcul depuis la base, états NON CALCULABLE / DONNÉES NON DISPONIBLES, filtrage par périmètre et tests.
---

# Indicateurs KPI CECAW 360

## 1. Définition partagée
`packages/shared/src/kpis/<code>.ts` exporte : `code` (K01…K10), `name`, `formula` (texte FR lisible), `numeratorDefinition`, `denominatorDefinition`, `sourceDescription`, `refreshFrequency`, paramètres utilisés (ex. MAX_REPORT_DELAY_MINUTES). Le seed synchronise ces définitions dans `KpiDefinition`.

## 2. Type de résultat unique
Tout KPI renvoie :
```ts
type KpiResult = {
  code: string; name: string; formula: string;
  period: { from: string; to: string };
  snapshotDate?: string;          // pour les KPI recouvrement
  scope: { regionIds?: string[]; agencyIds: string[]; agentId?: string };
  numerator: number | null; denominator: number | null;
  value: number | null;           // pourcentage arrondi à 1 décimale
  status: 'OK' | 'NON_CALCULABLE' | 'DONNEES_NON_DISPONIBLES';
  explanation?: string;
  refreshedAt: string; source: string;
};
```
- Source absente (pas de snapshot, pas de données de paiement) → `DONNEES_NON_DISPONIBLES`, numerator/denominator/value = null.
- Dénominateur = 0 → `NON_CALCULABLE`.
- Jamais de 0 de remplacement, jamais de valeur codée en dur.

## 3. Calcul
- Service `apps/api/src/modules/dashboards/kpis/<code>.service.ts`, requêtes Prisma ou SQL paramétré (`$queryRaw` avec tagged template, jamais de concaténation).
- **Périmètre obligatoire** : le service reçoit les agencyIds autorisés de l'utilisateur, intersectés avec les filtres demandés. Aucun appel sans périmètre.
- Filtres : région, agence, agent, type de mission, période, statut, domaine.

Règles par indicateur :
- K01 : missions CLOSED éligibles / missions planifiées éligibles (exclure DRAFT ; documenter le traitement de CANCELLED).
- K02 : rapports reçus (submittedAtServer) dans le délai / rapports attendus.
- K03 : rapports ON_SITE_COHERENT / rapports éligibles dont le lieu de référence est VERIFIED.
- K04 : missions avec CounterVerification / missions éligibles au contrôle (MissionType.requiresSupervisorReview).
- K05 : actions clôturées avant dueAt / actions échues éligibles.
- K06, K07, K08 : voir section 4.
- K09 : promesses échues NOT_HONORED vérifiées / promesses échues dont le statut est vérifiable. Les PENDING_VERIFICATION sont exclues des deux termes ; si aucune n'est vérifiable → DONNEES_NON_DISPONIBLES.
- K10 : rapports dont (recordedAtDevice − checkOutAtDevice) > seuil / rapports éligibles. Mentionner que le seuil est provisoire.

## 4. Couverture des débiteurs (K06–K08)
- Fixer UN `snapshotDate` (par défaut le plus récent ≤ fin de période) ; ne jamais mélanger plusieurs arrêtés.
- P = `COUNT(DISTINCT clientId)` des DebtorSnapshot de ce snapshot dans le périmètre.
- A = débiteurs distincts de P ayant ≥1 mission de recouvrement avec visite/tentative dans la période.
- C = débiteurs distincts de P avec contact effectif dans la période (une tentative sans contact compte dans A, pas dans C).
- K08 = |P| − |A|, avec la liste consultable des débiteurs sans action.
- Un débiteur à plusieurs crédits ou plusieurs visites compte une fois.
- Afficher la période d'intervention ET la date du snapshot.

## 5. Exposition
- `GET /api/v1/dashboard/kpis?codes=…&filters…` renvoie des `KpiResult[]`.
- Chaque carte KPI web affiche formule, numérateur/dénominateur, période, périmètre, source, date d'actualisation, et un lien vers la liste détaillée (filtrée par le même périmètre). Les statuts non OK s'affichent en clair (« NON CALCULABLE », « DONNÉES NON DISPONIBLES »), pas en « 0 % ».

## 6. Tests obligatoires
- Jeu pédagogique : 120 éligibles, 75 avec action, 48 contactés → K06 = 62,5 %, K07 = 40 %, K08 = 45, recalculés depuis la base.
- Débiteur visité 3 fois → compté une fois.
- Débiteur à 2 crédits → compté une fois.
- Snapshot absent → DONNEES_NON_DISPONIBLES.
- Dénominateur nul → NON_CALCULABLE.
- Utilisateur d'agence A ne voit pas les données de l'agence B dans le KPI, la liste détaillée ni l'export.

Terminer par `cecaw-garde-fous-metier`.
