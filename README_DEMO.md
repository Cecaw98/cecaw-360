# CECAW 360 — Guide de la démonstration

> Toutes les données sont **fictives** et générées par le seed. Aucune donnée réelle de client CECAW.
> Le bandeau « DÉMONSTRATION — DONNÉES FICTIVES » est affiché sur le web et le mobile.

## Scénario du 17 décembre

Le déroulé détaillé (comptes, étapes, messages, chiffres attendus, préparation et plan de repli) est
dans [`docs/demo/SCENARIO_17_DECEMBRE.md`](docs/demo/SCENARIO_17_DECEMBRE.md). Il est rejoué
automatiquement par `pnpm test:e2e:demo` (base de test), qui régénère les captures de repli dans
`tests/e2e/demo/screenshots/`.

## Mot de passe des comptes de démonstration

Tous les comptes de démonstration partagent le mot de passe défini dans la variable
**`DEMO_PASSWORD`** du fichier `.env` local du poste. Il a été généré aléatoirement à l'installation
et n'est écrit nulle part ailleurs. Il est haché en Argon2id lors du seed ; relancer `pnpm db:seed`
réaligne les comptes sur la valeur courante de `DEMO_PASSWORD` et les déverrouille.

**Ces comptes et ce mot de passe ne doivent jamais exister en production.**

## Comptes recommandés pour la démonstration

On se connecte avec le **matricule** (insensible à la casse) ou l'adresse e-mail
`<matricule>@demo.cecaw360.local`.

| Profil                                         | Matricule | Périmètre d'agences                    |
| ---------------------------------------------- | --------- | -------------------------------------- |
| Agent terrain                                  | `AGT-001` | AG-01 Agence Douala Akwa               |
| Agent terrain (autre agence, contrôle négatif) | `AGT-004` | AG-02 Agence Douala Bonabéri           |
| Superviseur                                    | `SUP-01`  | AG-01                                  |
| Chef d'agence                                  | `CHF-01`  | AG-01                                  |
| Recouvrement                                   | `REC-01`  | AG-01                                  |
| Responsable régional                           | `RR-01`   | AG-01, AG-02 (Région Littoral fictive) |
| Contrôle et audit                              | `CTL-01`  | les 6 agences                          |
| Direction générale                             | `DG-01`   | les 6 agences                          |
| Administrateur fonctionnel                     | `ADF-01`  | les 6 agences                          |
| Administrateur IT                              | `AIT-01`  | les 6 agences                          |

Le seed crée au total 42 comptes : 15 agents terrain (`AGT-001` à `AGT-015`), 6 superviseurs, 6 chefs
d'agence, 6 agents de recouvrement, 3 responsables régionaux, 2 contrôleurs, 2 Direction, 2 administrateurs.
Les noms de personnes sont des combinaisons synthétiques ; les téléphones utilisent le préfixe `+237 000`,
qui ne correspond à aucun abonné réel.

## Données générées (D-012)

- 3 régions et 6 agences **fictives** (noms géographiques plausibles, sans prétendre correspondre à
  l'inventaire officiel de CECAW), 2 zones par agence.
- Environ 600 clients (extractions de démonstration `CB-DEMO-…` / `AX-DEMO-…`), 250 prospects,
  environ 500 lieux, sur un historique de 6 mois calculé à partir de `DEMO_ANCHOR_DATE`.
- **Missions (étape 2)** : environ 4 800 missions sur 6 mois et 2 semaines de planification, tous statuts,
  avec réaffectations, reports et annulations motivés, sorties spontanées, retards et quelques doublons
  volontaires (alerte de coordination). Changer `DEMO_ANCHOR_DATE` exige `pnpm db:reset:demo` avant le seed.
- Les visites et rapports (étape 3), contre-vérifications, actions, promesses et snapshots de débiteurs
  (étape 4) sont ajoutés ensuite.

### Chiffres attendus du jeu de recouvrement (étape 4, D-006)

Sur le dernier snapshot : 120 débiteurs éligibles, 75 avec action, 48 contactés, 45 sans action, soit
**couverture 62,5 % · contact 40 % · sans action 45**. Ces valeurs sont recalculées depuis la base par
l'API (`/recovery/coverage`) ; elles ne figurent que dans ce document, dans les tests et dans
`pnpm demo:check`, qui les recalcule par une requête SQL indépendante.

- **Période** : les 30 jours qui se terminent à la fin du jour d'ancrage (`DEMO_ANCHOR_DATE`, heure de
  Douala). Les chiffres exacts valent pour ce jour-là : le lendemain, la période glisse. Le jour J,
  ancrer la démonstration au 17/12 et réinitialiser la base le matin même ou la veille.
- **Snapshot** : 6 arrêtés mensuels fictifs (le dernier la veille de l'ancre) ; seul le dernier sert
  au calcul, jamais un mélange de dates.
- **Preuves de non double comptage** : 20 débiteurs ont deux crédits, 10 débiteurs ont plusieurs
  visites dans la période.
- **Cas limite** : l'agence AG-06 n'a pas de débiteur dans le snapshot ; elle affiche « DONNÉES NON
  DISPONIBLES ».
- **Scénario 4** : deux visites de recouvrement sont planifiées le jour d'ancrage pour `REC-01`
  (9 h et 11 h, Douala) chez des débiteurs déjà contactés. Les réaliser ne change ni la couverture,
  ni le taux de contact.
- **Promesses** : environ 60 % des promesses échues ont une vérification enregistrée par un tiers
  (relevé fictif) ; les autres restent « À VÉRIFIER ».

## Réinitialiser la démonstration

```bash
pnpm db:reset:demo   # vérifie APP_MODE=DEMO, le nom de base et le marqueur CECAW360:DEMO
pnpm db:seed
```

Pour le jour J, fixer `DEMO_ANCHOR_DATE=2026-12-17` dans `.env` avant le seed (D-007), afin que
« aujourd'hui », « en retard » et « échue » correspondent à la date de la présentation.
