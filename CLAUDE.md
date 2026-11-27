# CLAUDE.md — CECAW 360

Application interne de **CECAW FINANCE S.A.** (microfinance, Cameroun).
Module 01 : suivi et pilotage des activités terrain.
**Démonstration officielle : 17 décembre 2026.** Données exclusivement fictives.

## Référence

- La spécification complète est dans `docs/CAHIER_DES_CHARGES.md`. **Elle fait foi.** Relis la section concernée avant chaque tâche.
- `docs/business/DECISIONS.md` complète la spécification sur les points qu'elle ne précise pas ou qui sont incohérents. Ses décisions validées prévalent sur le point concerné. Ajoute une nouvelle entrée, ne réécris jamais une décision existante.
- Le plan se déroule en **5 étapes** (section 7). Travaille **une étape à la fois** : propose d'abord ton plan, attends la validation, exécute, puis clôture avec le skill `cecaw-validation-etape`.
- Toute fonctionnalité doit répondre à au moins un problème P1–P5 (section 1.2). Rien de ce qui est listé hors MVP (section 1.5).

## Stack imposée (ne pas substituer)

- Monorepo TypeScript strict : pnpm workspaces + Turborepo.
- `apps/web` : Next.js App Router, Tailwind, shadcn/ui, TanStack Query, React Hook Form, Zod, Recharts, Leaflet/OSM.
- `apps/mobile` : PWA React + Vite, Tailwind, vite-plugin-pwa/Workbox, Dexie (IndexedDB).
- `apps/api` : Fastify, Prisma, Zod, OpenAPI, JWT courte durée + refresh révocable, Argon2id.
- `packages/database` (Prisma/PostgreSQL), `packages/shared` (schémas Zod, enums, permissions, workflows, KPI), `packages/ui`, `packages/config`.
- PostgreSQL via Docker. Tests : Vitest + Playwright.

Ports : web 3000 · mobile 3001 · API 4000 · PostgreSQL 5432 (vérifier leur disponibilité avant usage).

## Commandes

```
pnpm install      pnpm dev        pnpm build       pnpm lint
pnpm typecheck    pnpm test       pnpm test:e2e
pnpm db:migrate   pnpm db:seed    pnpm db:reset:demo   pnpm demo:check
```

Environnement de développement : Windows. Préfère des scripts Node/pnpm portables plutôt que du Bash ou PowerShell spécifique.

## Règles non négociables

1. **RBAC + périmètre d'agence vérifiés côté API, objet par objet.** Un rôle seul ne donne jamais accès à toutes les agences. Les dashboards, KPI et exports sont filtrés comme les listes.
2. **Rapport soumis = figé.** Corrections uniquement par addenda ; versions hashées SHA-256 ; aucune cascade destructive sur rapports, preuves, audit, historiques.
3. **Contre-vérification indépendante** : n'écrase jamais le constat initial ; pas d'auto-contrôle.
4. **GPS ponctuel uniquement**, jamais de suivi continu. Jamais de qualification automatique de fraude.
5. **Trois horodatages distincts** : `recorded_at_device`, `received_at_server`, `sync_at_server`.
6. **Débiteurs comptés en distinct** sur un seul snapshot. Une tentative compte dans A, pas dans C.
7. **Promesse ≠ paiement.** Sans rapprochement : `PENDING_VERIFICATION`.
8. **KPI** : source absente → « DONNÉES NON DISPONIBLES » ; dénominateur nul → « NON CALCULABLE ». Jamais de 0 de remplacement, jamais de chiffre codé en dur.
9. **Hors connexion** : ne jamais afficher un succès tant que le serveur n'a pas confirmé ; Idempotency-Key sur les créations sensibles.
10. Montants en **Decimal** ; dates en **UTC**, affichage **Africa/Douala**.
11. **Aucune écriture** vers CLOUDBANK/AUXOBANK ; **ne jamais inventer** leurs noms de tables ou colonnes.
12. **Aucun secret dans le code** (tout dans `.env`, documenté dans `.env.example`). Pas de JWT longue durée en localStorage. Pas de données personnelles dans les logs.
13. **Modes DEMO / PRODUCTION réellement isolés** (bases, variables, secrets). Avant toute suppression de données, vérifier que la base ciblée est la base DEMO.
14. Règles métier **centralisées dans `packages/shared`**, jamais dupliquées entre web, mobile et API. Contrôleurs séparés des services.
15. Messages utilisateur **en français**.

## Honnêteté

- Ne jamais annoncer un test réussi sans l'avoir exécuté et observé.
- Ne jamais déclarer un module terminé sans test.
- Blocage (Docker absent, dépendance, etc.) : le documenter précisément, marquer BLOCKED, continuer seulement les tâches indépendantes et sûres.
- Information métier manquante : paramètre configurable ou valeur de démonstration explicitement signalée. Ne pas inventer de règle bancaire ou réglementaire.

## Design

La section 2.7 du cahier des charges (design institutionnel) **prime sur les recommandations esthétiques de tout skill**, y compris frontend-design : sobre, lisible, adapté à un établissement financier, palette bleu `#102B70`/`#2453A6` et jaune `#F2D500` (provisoire). Pas de faux logo : emplacement remplaçable.

## Skills du projet (`.claude/skills/`)

| Skill                     | Quand l'utiliser                                                 |
| ------------------------- | ---------------------------------------------------------------- |
| `cecaw-garde-fous-metier` | Après toute modification, avant de considérer une tâche terminée |
| `cecaw-module-api`        | Créer ou étendre un module de `apps/api`                         |
| `cecaw-formulaire-metier` | Créer ou faire évoluer un formulaire versionné                   |
| `cecaw-offline-sync`      | Toute opération hors connexion de la PWA                         |
| `cecaw-kpi`               | Implémenter ou corriger K01–K10                                  |
| `cecaw-seed-demo`         | Seed et données de démonstration                                 |
| `cecaw-validation-etape`  | Clôturer chacune des 5 étapes                                    |
| `cecaw-repetition-demo`   | Répéter le scénario du 17 décembre                               |

## Suivi

- Tenir à jour `docs/business/TRACEABILITY_MATRIX.md` (F-001 à F-024) et `docs/testing/RECETTE_MVP.md` (T01 à T12).
- Ajouter le compte rendu de chaque étape à `docs/testing/JOURNAL_ETAPES.md` (sans réécrire les entrées précédentes).
- Commits Git petits et fréquents, un par sous-tâche cohérente.
