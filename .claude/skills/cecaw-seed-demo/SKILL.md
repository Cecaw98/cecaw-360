---
name: cecaw-seed-demo
description: Créer ou enrichir le seed de démonstration CECAW 360 (données fictives cohérentes, idempotent, limité à la base DEMO) et vérifier ses relations et ses chiffres attendus.
---

# Seed de démonstration CECAW 360

Fichier principal : `packages/database/prisma/seed.ts`, découpé en modules `packages/database/prisma/seed/<domaine>.ts` appelés dans l'ordre des dépendances.

## 1. Garde de sécurité (en premier, toujours)

- Refuser l'exécution si `APP_MODE !== 'DEMO'` ou si `DATABASE_URL` ne désigne pas la base de démonstration (nom attendu configuré, ex. `cecaw360_demo`).
- `db:reset:demo` : même contrôle **avant** toute suppression, puis afficher la base ciblée. Aucun contournement par variable cachée.
- Ne jamais lire de fichier contenant des données réelles.

## 2. Reproductibilité

- Générateur pseudo-aléatoire à graine fixe (`faker.seed(360)` avec locale `fr` ou une liste de noms synthétiques) : deux exécutions donnent les mêmes données.
- Codes prévisibles : `REG-01`, `AG-01`…`AG-06`, `AGT-001`, `MIS-2026-0001`, `DEB-PED-001` (jeu pédagogique).
- **Idempotence** : `upsert` sur des clés naturelles uniques (code, employeeCode, (sourceSystem, sourceClientId)) ; relancer le seed ne crée aucun doublon.
- Dates calculées relativement à une date d'ancrage configurable `DEMO_ANCHOR_DATE` (par défaut 2026-12-17) afin que « aujourd'hui », « en retard », « échue » restent cohérents le jour de la démo.

## 3. Volumes cibles

3 régions, 6 agences (noms plausibles, non présentés comme officiels), 15 agents, 6 superviseurs, 6 chefs d'agence, 2 contrôleurs, 2 Direction, 2 admins ; 200 clients, 80 prospects, 100 crédits, 60 débiteurs distincts en impayé, 40 garanties, 30 cautions, 150 localisations ; ≥120 missions couvrant tous les domaines et les statuts PLANNED, ASSIGNED, IN_PROGRESS, REPORT_SUBMITTED, CLOSED, POSTPONED (avec motif), CANCELLED (avec motif), spontanées.

Rapports : soumis, brouillons, sur place, tardifs, sans GPS, GPS imprécis, hors lieu ; contre-vérifications concordantes et divergentes ; actions ouvertes et échues ; promesses RECORDED / PENDING_VERIFICATION.

## 4. Jeu pédagogique de recouvrement

- Identifié clairement (agence ou campagne dédiée « PEDAGOGIQUE », préfixe `DEB-PED-`).
- Un seul snapshotDate. 120 débiteurs éligibles ; 75 distincts avec action ; parmi eux 48 avec contact effectif (27 avec tentatives seulement) ; 45 sans action.
- Ajouter volontairement des visites multiples chez certains débiteurs et des débiteurs à plusieurs crédits pour prouver l'absence de double comptage.
- Les chiffres attendus (62,5 % / 40 % / 45) ne sont **jamais** écrits dans le code applicatif ; ils figurent seulement dans les tests et dans `README_DEMO.md`.

## 5. Cohérence

- Données importées : sourceSystem (CLOUDBANK/AUXOBANK fictifs), sourceRecordId, sourceSnapshotAt, importBatchId via un ImportBatch de démonstration.
- Montants en Decimal (chaînes), en FCFA, valeurs plausibles.
- Coordonnées GPS dans des zones plausibles des villes des agences ; certains lieux VERIFIED, d'autres DECLARED.
- Rapports soumis : ReportVersion avec hash SHA-256 réellement calculé ; AuditEvent cohérents.
- Horodatages ordonnés : scheduled ≤ checkIn ≤ checkOut ≤ recorded ≤ received ≤ synced (sauf cas volontairement incohérents documentés).

## 6. Comptes de démonstration

- Un compte par profil (agent, superviseur, chef d'agence, recouvrement, contrôle, direction, admin), mots de passe lus depuis `DEMO_PASSWORD` (ou variables par profil) dans `.env` local, hashés Argon2id. Aucun mot de passe en dur.
- Documenter identifiants et méthode de génération dans `README_DEMO.md`.

## 7. Vérification après seed

Script `pnpm demo:check` (ou partie de celui-ci) qui vérifie :

- volumes minimaux atteints ;
- aucune relation orpheline (crédit sans client, garantie sans dossier compatible) ;
- KPI K06/K07/K08 du jeu pédagogique = 62,5 / 40 / 45 en interrogeant le service KPI réel ;
- les comptes de démo se connectent ;
- deux exécutions successives du seed donnent les mêmes comptes de lignes.

Terminer par `cecaw-garde-fous-metier`.
