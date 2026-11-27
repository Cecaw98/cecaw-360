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
