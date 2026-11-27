# Licences

## Code source de CECAW 360

Le code source, la documentation, les configurations et les données de démonstration de ce dépôt sont
la propriété de **CECAW FINANCE S.A.** Usage interne. Tous droits réservés.

## Composants tiers principaux

Toutes les dépendances sont des logiciels libres ; aucune plateforme SaaS n'est requise.

| Composant                                                                                 | Licence            |
| ----------------------------------------------------------------------------------------- | ------------------ |
| Node.js, TypeScript                                                                       | MIT / Apache-2.0   |
| pnpm, Turborepo                                                                           | MIT                |
| Fastify et plugins `@fastify/*`                                                           | MIT                |
| Prisma (CLI, client, adaptateur PostgreSQL)                                               | Apache-2.0         |
| node-postgres (`pg`)                                                                      | MIT                |
| `@node-rs/argon2`                                                                         | MIT                |
| Zod                                                                                       | MIT                |
| Next.js, React                                                                            | MIT                |
| Vite, vite-plugin-pwa, Workbox                                                            | MIT                |
| Tailwind CSS                                                                              | MIT                |
| shadcn/ui (composants recopiés), Radix UI, class-variance-authority, clsx, tailwind-merge | MIT                |
| Lucide Icons                                                                              | ISC                |
| TanStack Query, React Hook Form                                                           | MIT                |
| Vitest, Playwright, ESLint, Prettier, esbuild, tsx                                        | MIT / Apache-2.0   |
| PostgreSQL                                                                                | PostgreSQL License |

À ajouter lors de leur introduction : Recharts (MIT), Leaflet (BSD-2-Clause), Dexie (Apache-2.0).
Les fonds de carte **OpenStreetMap** sont sous licence ODbL et exigent l'attribution
« © les contributeurs d'OpenStreetMap » sur chaque carte.

La liste exhaustive des dépendances et de leurs licences sera produite à l'étape 5 avec
`pnpm licenses list`.
