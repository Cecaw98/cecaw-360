---
name: cecaw-validation-etape
description: Clôturer une étape du plan CECAW 360 : lancer les vérifications, contrôler les critères d'acceptation, mettre à jour la matrice de traçabilité et produire le compte rendu d'étape.
---

# Validation d'étape CECAW 360

À utiliser à la fin de chacune des 5 étapes du plan (1 Socle/Auth, 2 Planification, 3 Mobile/Rapports, 4 Vérification/KPI, 5 Seed/Tests/Livraison), ou quand l'utilisateur demande « où en est-on ».

## 1. Exécuter réellement les vérifications

Depuis la racine du monorepo, dans cet ordre, en capturant la sortie :

```
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Puis selon l'étape : `pnpm db:migrate` (base DEMO uniquement), `pnpm test:e2e`, `pnpm demo:check`.

Règles :

- Ne jamais annoncer un succès non observé. Copier le résumé réel (nombre de tests passés/échoués).
- Si un service manque (Docker, PostgreSQL, navigateur Playwright), noter le blocage précis et marquer BLOCKED — ne pas simuler.
- Avant toute commande destructive sur la base, vérifier que DATABASE_URL pointe vers la base DEMO.

## 2. Contrôler les critères d'acceptation

Reprendre la liste « VALIDATION OBLIGATOIRE » de l'étape dans `docs/CAHIER_DES_CHARGES.md` (section 7) et, pour chaque critère, indiquer : ✅ prouvé (par quel test ou quelle commande), ⚠️ partiel, ❌ non fait. Un critère n'est ✅ que s'il est couvert par un test automatisé ou une vérification reproductible.

Pour l'étape 4 et 5, vérifier en plus le jeu pédagogique de recouvrement : 120 éligibles, 75 avec action, 48 contactés, 45 sans action → 62,5 % / 40 % / 45, recalculés depuis la base (pas codés en dur).

## 3. Mettre à jour la traçabilité

`docs/business/TRACEABILITY_MATRIX.md` : pour chaque exigence F-001…F-024 touchée, renseigner module, fichiers principaux, routes, tests, état (NOT_STARTED / IN_PROGRESS / IMPLEMENTED / TESTED / BLOCKED). TESTED exige des tests verts à l'étape 1.

Mettre à jour aussi l'état des tests métier T01…T12 dans `docs/testing/RECETTE_MVP.md`.

## 4. Produire le compte rendu d'étape

Format imposé, en français :

```
## Compte rendu — Étape N : <titre>
**Fichiers créés / modifiés** : …
**Modules réalisés** : …
**Commandes exécutées** : … (avec résultat)
**Résultats des tests** : X passés / Y échoués / Z ignorés
**Critères d'acceptation** : tableau ✅/⚠️/❌
**Anomalies restantes** : …
**Décisions techniques** : … (arbitrages et raisons)
**Prochaine étape** : …
```

L'ajouter à `docs/testing/JOURNAL_ETAPES.md` (append, ne jamais réécrire les entrées précédentes).

## 5. Décider

Ne passer à l'étape suivante que si aucun critère bloquant n'est ❌. Sinon, corriger d'abord, ou lister explicitement ce qui reste et ce qui peut avancer en parallèle sans risque.

Rappel calendrier : démonstration le 17 décembre 2026 — signaler tout retard qui menace un des 8 scénarios de démonstration.
