# Installation — poste de développement et poste de démonstration

## 1. Prérequis

| Outil               | Version vérifiée                                         | Remarque                                             |
| ------------------- | -------------------------------------------------------- | ---------------------------------------------------- |
| Node.js             | 24.11                                                    | `node -v`                                            |
| pnpm                | 12.23                                                    | version figée dans `package.json` (`packageManager`) |
| PostgreSQL          | 19.0 (service Windows natif)                             | voir D-001 ; toute version ≥ 17 devrait convenir     |
| Git                 | 2.51                                                     |                                                      |
| Chromium Playwright | installé par `pnpm --filter @cecaw/e2e install:browsers` | tests E2E uniquement                                 |

Ports utilisés : web 3000, mobile 3001, API 4000, PostgreSQL 5432. Vérifier leur disponibilité avant
le démarrage ; ne pas arrêter un processus inconnu qui les occuperait.

## 2. Configuration

1. Copier `.env.example` en `.env` à la racine (le fichier `.env` n'est jamais versionné).
2. Renseigner :
   - `POSTGRES_SUPERUSER_PASSWORD` et `POSTGRES_ADMIN_URL` (mot de passe **encodé pour URL** :
     `@` → `%40`, `*` → `%2A`…) — utilisés uniquement par `pnpm db:setup` ;
   - `DB_APP_PASSWORD` et les trois URL (`DATABASE_URL`, `SHADOW_DATABASE_URL`, `TEST_DATABASE_URL`) ;
   - `JWT_ACCESS_SECRET`, `COOKIE_SECRET` : au moins 32 caractères aléatoires, différents par environnement ;
   - `DEMO_PASSWORD` : mot de passe des comptes de démonstration.

   Pour générer un secret : `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.

3. Laisser `APP_MODE=DEMO`. Le mode `PRODUCTION` exige une configuration, des bases et des secrets
   distincts et une décision formelle de mise en service (§5.4) ; il n'est jamais activé par défaut.

## 3. Base de données

```bash
pnpm install          # génère aussi le client Prisma
pnpm db:setup         # rôle cecaw_app (non superutilisateur) + bases cecaw360_demo / _shadow / _test
pnpm db:migrate       # base DEMO
pnpm db:migrate -- --test   # base de test (tests d'intégration et E2E)
pnpm db:seed
```

`db:setup` est idempotent et ne supprime rien. Il pose sur chaque base un marqueur
(`COMMENT ON DATABASE … IS 'CECAW360:DEMO'`) que vérifient le seed, les migrations et la
réinitialisation avant toute écriture massive.

**Recommandation de sécurité (poste de développement)** : limiter PostgreSQL aux connexions locales
(`listen_addresses = 'localhost'` dans `postgresql.conf`, puis redémarrage du service).

### Alternative Docker

`docker-compose.yml` fournit un PostgreSQL pour les postes équipés de Docker. **Non testé sur le poste
de développement actuel** (Docker absent, D-001). Adapter ensuite `POSTGRES_ADMIN_URL` au
superutilisateur du conteneur et lancer `pnpm db:setup`.

## 4. Lancement

```bash
pnpm dev            # API http://localhost:4000 (docs : /docs), web http://localhost:3000, mobile http://localhost:3001
```

Le navigateur doit joindre l'API par **`localhost`** (et non `127.0.0.1`) : les cookies de session
sont `SameSite=Strict` et le web, le mobile et l'API doivent appartenir au même site.

## 5. Vérifications

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm test:e2e
```

## 6. Limites connues de l'installation actuelle

- Pas de HTTPS en local : les cookies `Secure` ne sont activés que si les origines sont en `https://`.
- Sauvegarde, restauration, procédure de déploiement et retour arrière : à documenter à l'étape 5.
