# Paramètres métier — lot F

Inventaire du 02/12/2026. Point de gestion : Administration › Configurations. Périmètre global ; modification avec motif, révision attendue et audit. Une valeur par défaut est proposée lorsque le paramètre n’a pas encore de ligne en base ; l’écran le distingue par sa révision initiale.

## Paramètres administrables

- `MAX_GPS_DISTANCE_METERS` : distance maximale au lieu de référence, 150 mètres par défaut. Cohérence des rapports et contre-vérifications.
- `MAX_GPS_ACCURACY_METERS` : précision GPS maximale, 50 mètres. Cohérence des rapports.
- `MAX_REPORT_DELAY_MINUTES` : délai de saisie après visite, 60 minutes. Cohérence et indicateurs.
- `REPORT_SUBMISSION_DEADLINE_MINUTES` : délai de réception serveur, 1 440 minutes. Alertes et rapports manquants.
- `PROMISE_DUE_SOON_DAYS` : anticipation de l’échéance d’une promesse, 3 jours. Tableaux de bord, recouvrement et alertes.
- `DUPLICATE_WINDOW_DAYS` : recherche de missions redondantes, 3 jours.
- `DEFAULT_ACTION_DUE_DAYS` : échéance proposée pour une action sans date explicite, 7 jours.
- `FIELD_POSITION_STALE_MINUTES` : ancienneté signalée sur la carte terrain, 240 minutes.
- `DEFAULT_ANALYSIS_PERIOD_DAYS` : période par défaut des indicateurs et du recouvrement, 30 jours, de 1 à 366. Les services d’export suivent la même valeur ; une période demandée explicitement reste prioritaire.
- `FIELD_POSITION_LOOKBACK_DAYS` : recherche par défaut des dernières positions terrain, 7 jours, de 1 à 31.

Source des définitions : `packages/shared/src/constants/index.ts`. Lecture effective : `apps/api/src/lib/thresholds.ts`. Stockage : `ThresholdSetting`, avec valeur, caractère provisoire, révision, auteur et date de modification. Les critères déjà figés dans un rapport ne sont jamais recalculés rétroactivement.

## Valeurs conservées hors de cet écran

- Secrets, connexions aux bases, origines réseau et configuration d’authentification : environnement `.env` et configuration technique.
- Limites de sécurité et de charge : pagination, taille des imports et preuves, nombre de relevés cartographiques, période maximale de carte, fenêtres de tolérance d’horloge et verrouillage d’idempotence. Elles restent contrôlées par le code et les variables techniques existantes.
- Règles métier d’intégrité : statut et gel d’un rapport soumis, auteurs et contre-vérificateurs distincts, périmètres d’agence, transitions et références bancaires en lecture seule. Elles ne sont jamais des options désactivables.
- Raccourcis de filtre comme Aujourd’hui, Hier et 7 jours, unités et constantes de conversion : choix d’interface ou conventions, pas des règles métier à déplacer en base.

Les valeurs de démonstration ne valent pas homologation métier. Les modifications sont effectives sur les nouvelles lectures et opérations concernées ; une sélection de période explicite n’est pas écrasée par un changement de valeur par défaut.
