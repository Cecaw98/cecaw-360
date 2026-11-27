---
name: cecaw-garde-fous-metier
description: Vérifier qu'un changement de code CECAW 360 respecte les invariants métier et sécurité (rapports figés, KPI, débiteurs, promesses, GPS, RBAC par agence) avant de le considérer terminé.
---

# Garde-fous métier CECAW 360

À appliquer à chaque modification touchant l'API, le schéma Prisma, les KPI, la PWA ou les exports. Relire le diff, puis passer chaque point. Tout point violé doit être corrigé ou signalé explicitement (jamais passé sous silence).

## 1. Contrôle d'accès (le plus critique)

- Chaque endpoint vérifie : authentification, permission (resource/action/scope) ET périmètre d'agence (UserAgencyScope) — un rôle seul ne suffit jamais.
- Contrôle objet par objet : charger l'entité, vérifier son agencyId contre le périmètre de l'utilisateur. Un ID modifié dans l'URL doit renvoyer 403/404.
- Les lieux polymorphiques (ownerType/ownerId) : valider que le propriétaire existe et appartient au périmètre.
- Les agrégats (dashboards, KPI, exports CSV/PDF) appliquent le même filtrage que les listes.
- Un test d'accès interagences existe pour toute nouvelle route.

## 2. Rapports et preuves

- Un rapport SUBMITTED n'est modifiable par aucun endpoint ordinaire ; les corrections passent par ReportAddendum.
- Chaque ReportVersion a un hash SHA-256 ; la formVersion historique n'est jamais remplacée.
- Aucune cascade destructive (onDelete: Cascade) sur Report, ReportVersion, Evidence, AuditEvent, CounterVerification.
- Evidence : stockage privé, pas d'URL publique permanente, MIME + taille validés côté serveur, sha256 enregistré.
- Contre-vérification : n'écrase jamais le constat initial ; l'auteur du rapport ne peut pas contre-vérifier son propre rapport.
- ADMIN_IT ne peut pas modifier un rapport métier.

## 3. Horodatage et GPS

- Trois horodatages distincts conservés : recorded_at_device, received_at_server, sync_at_server.
- Captures GPS ponctuelles uniquement (check-in / check-out / preuve) — aucun suivi continu, aucun watchPosition en arrière-plan.
- Distance calculée par Haversine, seulement si le lieu de référence est VERIFIED et la précision suffisante.
- Seuils (MAX_GPS_DISTANCE_METERS, MAX_GPS_ACCURACY_METERS, MAX_REPORT_DELAY_MINUTES) lus depuis la configuration, marqués provisoires.
- Les statuts GPS (ON_SITE_COHERENT, OFF_SITE_REVIEW…) portent une explication ; jamais de qualification « fraude ».

## 4. Recouvrement et KPI

- Débiteurs comptés en DISTINCT clientId sur un seul snapshotDate ; plusieurs visites ou plusieurs crédits ne gonflent pas |A|, |C| ou |P|.
- Tentative sans contact : compte dans A, pas dans C.
- Période d'intervention et date de snapshot affichées séparément.
- Une PaymentPromise n'est jamais HONORED/PARTIALLY_HONORED/NOT_HONORED sans rapprochement de paiement de référence ; sinon PENDING_VERIFICATION.
- KPI : source absente → « DONNÉES NON DISPONIBLES » ; dénominateur nul → « NON CALCULABLE ». Jamais de 0 de remplacement, jamais de chiffre codé en dur.
- Chaque KPI expose nom, formule, période, périmètre, numérateur, dénominateur, date d'actualisation, source, état de calculabilité.

## 5. Données et intégrations

- Montants en Decimal, jamais Float/number flottant.
- Dates stockées en UTC, affichées en Africa/Douala.
- Données importées : sourceSystem, sourceRecordId, sourceSnapshotAt, importBatchId conservés ; unicité (sourceSystem, sourceId).
- Aucune écriture vers CLOUDBANK/AUXOBANK ; aucun nom réel de table ou colonne inventé.
- Pas de fusion automatique incertaine de clients entre systèmes.

## 6. Sécurité générale

- Pas de secret dans le code ; nouvelles variables ajoutées à .env.example.
- Pas de JWT longue durée en localStorage ; refresh tokens hashés et révocables.
- Pas de données personnelles dans les logs techniques.
- Actions sensibles journalisées dans AuditEvent (auteur, action, entité, requestId, motif si requis, chaînage de hash).
- Créations sensibles protégées par Idempotency-Key.
- Mode DEMO : isolation réelle (base, variables, secrets distincts), pas seulement un bandeau.

## 7. Périmètre MVP

- La fonctionnalité répond à au moins un des problèmes P1–P5.
- Rien qui relève des exclusions (encaissement, décaissement, comptabilité, modification de soldes, GLPI, SaaS).

## Sortie attendue

Une courte liste : points conformes, points corrigés, points non conformes restants avec fichier et raison.
