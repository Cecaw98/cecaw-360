# CECAW 360

Application interne de **CECAW FINANCE S.A.** (établissement de microfinance, Cameroun).
**Module 01 — Suivi et pilotage des activités terrain** : PLANIFIER — EXÉCUTER — VÉRIFIER — SUIVRE — PILOTER.

> Démonstrateur (MVP) : données **exclusivement fictives**. Ce n'est pas une mise en production bancaire.
> Démonstration officielle : 17 décembre 2026.

## Composants

| Dossier             | Rôle                                                                            | Port |
| ------------------- | ------------------------------------------------------------------------------- | ---- |
| `apps/api`          | API métier Fastify (REST `/api/v1`, OpenAPI sur `/docs`)                        | 4000 |
| `apps/web`          | Supervision et pilotage (Next.js)                                               | 3000 |
| `apps/mobile`       | PWA des agents terrain (React + Vite)                                           | 3001 |
| `packages/database` | Schéma Prisma, migrations, garde d'environnement, seed                          | —    |
| `packages/shared`   | Règles métier communes : enums, permissions, workflows, schémas Zod, client API | —    |
| `packages/ui`       | Jetons de design et composants communs                                          | —    |
| `packages/config`   | Configuration TypeScript / ESLint partagée                                      | —    |
| `tests/e2e`         | Tests de bout en bout Playwright                                                | —    |

Références : [cahier des charges](docs/CAHIER_DES_CHARGES.md) · [registre des décisions](docs/business/DECISIONS.md) ·
[matrice de traçabilité](docs/business/TRACEABILITY_MATRIX.md) · [recette](docs/testing/RECETTE_MVP.md) ·
[journal des étapes](docs/testing/JOURNAL_ETAPES.md) · [notes de sécurité](docs/security/SECURITY_NOTES.md).

## Démarrage rapide (poste de développement Windows)

Prérequis : Node.js ≥ 24, pnpm 12, PostgreSQL ≥ 17 (service natif ou Docker). Détails :
[docs/deployment/INSTALLATION.md](docs/deployment/INSTALLATION.md).

```bash
pnpm install                 # dépendances + génération du client Prisma
cp .env.example .env         # puis renseigner les valeurs (secrets aléatoires)
pnpm db:setup                # crée le rôle applicatif et les bases DEMO / shadow / test
pnpm db:migrate              # applique les migrations sur la base DEMO
pnpm db:seed                 # données fictives de démonstration
pnpm dev                     # API :4000, web :3000, mobile :3001
```

Comptes de démonstration : voir [README_DEMO.md](README_DEMO.md).

## Commandes

| Commande                       | Effet                                                             |
| ------------------------------ | ----------------------------------------------------------------- |
| `pnpm dev`                     | Lance API, web et mobile en développement                         |
| `pnpm build`                   | Build de production de tous les paquets                           |
| `pnpm lint` / `pnpm typecheck` | Contrôles statiques                                               |
| `pnpm test`                    | Tests unitaires et d'intégration (base `cecaw360_test`)           |
| `pnpm test:e2e`                | Tests Playwright (API démarrée sur la base de test)               |
| `pnpm db:setup`                | Crée rôle et bases (superutilisateur, `APP_MODE=DEMO` uniquement) |
| `pnpm db:migrate`              | Migrations versionnées (jamais `prisma db push`)                  |
| `pnpm db:seed`                 | Seed de démonstration (refusé hors base DEMO)                     |
| `pnpm db:reset:demo`           | Réinitialise la base DEMO après vérification de la garde          |
| `pnpm demo:check`              | Vérifications de la démonstration (complété à l'étape 5)          |

## Principes non négociables

Contrôle d'accès vérifié par l'API objet par objet et par périmètre d'agence ; rapport soumis figé
(addenda, versions SHA-256, triggers en base) ; contre-vérification indépendante ; GPS ponctuel
uniquement ; trois horodatages distincts ; débiteurs comptés en distinct ; promesse ≠ paiement ;
KPI jamais inventés ; aucune écriture vers CLOUDBANK / AUXOBANK ; aucun secret dans le code.
Voir [CLAUDE.md](CLAUDE.md).

## Administration et tableaux Kanban

- **Administration** (`/admin`) : point d’entrée pour les utilisateurs, configurations, imports, audit et suivi du projet, selon les habilitations.
- **Configurations métier** (`/admin/configurations`) : sept seuils existants (GPS, délais et alertes), modifiables par l’administrateur fonctionnel avec motif et audit. Les valeurs provisoires restent signalées ; les rapports soumis ne sont pas réécrits.
- **Kanban du projet** (`/admin/project`) : tâches de réalisation de CECAW 360, distinctes des missions. Création, description, responsable libre, priorité, échéance, modification et passage entre À faire / En cours / À valider / Bloqué / Terminé. Accès réservé aux administrateurs fonctionnel et IT. Stockage serveur, pas dans localStorage. Le tableau est initialement vide : créer les tâches à suivre.
- **Kanban des missions** (`/missions/kanban`) : colonnes correspondant aux statuts métier existants, recherche et filtre d’agence, pagination indépendante par colonne. Ouvrir une carte pour effectuer les actions autorisées ; aucun déplacement direct ne contourne le cycle de vie.

Avant de démarrer une installation existante, appliquer `pnpm db:migrate` avec sa configuration locale. La migration `20261203100000_administration_project_tasks` ajoute les tâches projet et leurs permissions. Aucune réinitialisation de données n’est nécessaire.

La gestion complète des agences, des versions de formulaires et des types de mission reste à développer : l’écran Configurations porte ici sur les seuils métier.
