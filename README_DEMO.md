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
- **Épargne mobile** : chaque agence dispose d'un collecteur fictif avec 4 clients AUXOBANK actifs.
  Dans « Nouvelle mission », choisir « Supervision Épargne mobile », l'agence et le collecteur,
  puis cocher plusieurs clients. Après affectation, ouvrir la mission sur la PWA : « Client contrôlé »,
  « Client absent » et « Non visité » restent trois résultats distincts ; les effectifs du rapport v3
  sont calculés depuis cette grille et vérifiés avant soumission.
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

## Prospection et transmission automatique (D-034)

Dans la PWA, utiliser un profil terrain autorisé (par exemple `AGT-001`) et ouvrir **Prospect +**. Le lieu d’activité et le domicile ont chacun leur adresse et leur capture GPS ; cocher « Renseigner le domicile » pour enregistrer les deux ensemble. Ne capturer un GPS que sur le lieu concerné.

Après enregistrement, la transmission part automatiquement ; l’écran Synchro sert au suivi et à la résolution des erreurs. Il ne faut plus cliquer sur « Synchroniser maintenant ». Sans réseau, la file reste sur le terminal ; elle reprend automatiquement au retour du réseau. Le service worker complète ce mécanisme en arrière-plan sur les navigateurs compatibles, sous réserve d’une session valide et des restrictions du téléphone. Si une mise à jour est proposée, l’appliquer après avoir terminé la saisie en cours.

## Parcours clients, habilitations et tableau projet

- Mobile : ouvrir http://localhost:3001 avec AGT-001 ; l’accueil affiche les raccourcis carrés. « Clients et prêts » recherche par nom, code ou téléphone dans l’agence autorisée. Ouvrir un client pour voir ses données et ses dossiers de prêts.
- Sur la fiche, « Ajouter des localisations » permet de saisir plusieurs adresses ensemble. Chaque ligne sélectionne le client, une garantie ou une caution du dossier, son type de lieu et sa propre position GPS. Les boutons « Localiser cette garantie / cette caution » présélectionnent le propriétaire. Le mobile envoie automatiquement, y compris après une saisie hors réseau.
- Web : http://localhost:3000/clients fournit la même consultation et l’ajout de plusieurs lieux, avec les droits du compte connecté. Les encours affichés sont ceux de l’extraction source datée.
- AIT-01 : Administration → Utilisateurs et habilitations pour les comptes et leurs périmètres ; Administration → Rôles et permissions pour la matrice des profils existants. Les modifications demandent un motif et s’appliquent aux requêtes suivantes. Le profil Administrateur IT est modifiable, y compris par le compte IT connecté ; cinq permissions essentielles (agences, lecture/gestion des utilisateurs et des rôles) restent verrouillées pour conserver l’accès à l’administration. Les autres profils portés par le compte connecté restent en lecture seule.
- AIT-01 ou ADF-01 : http://localhost:3000/admin/project pour le Kanban projet, ses filtres et sa vue par module. Les chiffres reflètent les tâches enregistrées ; alimenter ce tableau est distinct de l’audit du prompt initial.
- Recette isolée : `pnpm --filter @cecaw/e2e exec playwright test --config=playwright.prospect-sync.config.ts` démarre les ports 3100/3101/4100 et utilise exclusivement la base TEST. Ne pas lancer une autre suite contre cette même base en parallèle.

### Compte IT pour la formation (D-037)

AIT-01 dispose désormais des habilitations de tous les profils (84 permissions), sur web et mobile, dans les agences qui lui sont attribuées. Actualiser la page ou se reconnecter pour afficher les nouveaux menus. Il peut consulter et utiliser les modules terrain, rapports, recouvrement, contrôle et administration. L’exécution d’une mission et de son rapport exige son affectation au compte IT ; les validations et protections des dossiers restent en vigueur.

### Suivi des missions et portefeuille (D-038)

- Web : « Suivi des missions » ouvre http://localhost:3000/missions/kanban, avec progression, retards, priorités, agences et domaines métier. La dernière colonne distingue bien les cartes clôturées et annulées. Le tableau projet se nomme « Tableau de bord du projet » dans Administration.
- « Suivi du portefeuille » ouvre http://localhost:3000/portfolio. Rechercher un client ou une référence de crédit, filtrer, puis Consulter pour ouvrir ce crédit avec ses garanties et cautions. Chaque dossier affiche la date des données de référence ; la carte représente seulement les lieux dont le GPS est disponible.
- Mobile : raccourci carré « Suivi du portefeuille » sur http://localhost:3001/today, recherche des crédits puis consultation de leurs garanties/cautions et liens vers les cartes des lieux. Les dossiers financiers se consultent en ligne.
- AGT-001 voit les crédits de son agence ; AIT-01 voit ceux de ses agences attribuées. Les modifications de données terrain passent par la fiche client et ses formulaires existants ; aucune modification bancaire depuis le portefeuille.

## Lots E, F et B — carte terrain, paramètres et créations web

- Carte : http://localhost:3000/field-map, avec SUP-01, CHF-01, DG-01 ou AIT-01. Dernières positions ponctuelles par agent et terminal ; choisir un agent, une journée ou une période pour le parcours reconstitué. Les traits sont des liaisons entre relevés, pas la route réelle. Réduire la période si la limite de relevés est atteinte.
- Paramètres : http://localhost:3000/admin/configurations, avec ADF-01 ou AIT-01. Dix valeurs métier, dont la période d’analyse et l’ancienneté des positions ; motif obligatoire, révision et contrôle des modifications concurrentes. Inventaire : `docs/business/PARAMETRES_METIER.md`.
- Agent web : http://localhost:3000/agents/new, avec un compte autorisé à gérer les utilisateurs. Profil Agent terrain présélectionné, rattachement et périmètre obligatoires selon le profil.
- Prospect web : http://localhost:3000/prospects/new. Saisie des deux lieux, avec ou sans GPS, puis fiche de consultation. Ne capturer un GPS que lorsque l’on se trouve sur le lieu concerné.
- Agence : http://localhost:3000/admin/agencies, avec AIT-01 ou un profil auquel la permission globale de création a été explicitement accordée. Choisir une région existante ; l’agence entre dans le périmètre du créateur. Attribuer séparément les accès des autres utilisateurs.
- Recette dédiée : `pnpm --filter @cecaw/e2e exec playwright test --config=playwright.bef.config.ts`, sur 3100/3101/4100 et TEST, sans réinitialiser DEMO.

## Bulle d’aide contextuelle

Le bouton **Aide**, en bas à droite, ouvre les orientations de la page actuellement affichée sur le web et le mobile. Sur téléphone, il reste au-dessus du menu inférieur.

Lire les étapes et les points à retenir, puis faire défiler jusqu’aux **Pages liées** pour poursuivre dans une rubrique associée. La recherche retrouve une page ou une action, même sans accents ; choisir un résultat permet de lire son guide avant d’utiliser « Aller à la page ». Les liens proposés respectent les habilitations et les écrans disponibles sur la plateforme.

Échap ou la croix ferment la fenêtre. La saisie non enregistrée de la page reste intacte tant que l’on ne choisit pas de naviguer vers une autre page. L’aide est locale et reste consultable sur le mobile déjà ouvert hors réseau.

Maintenance : `packages/shared/src/help/catalog.ts` contient les guides, routes, prérequis et liens. Le test de couverture signale une nouvelle route livrée sans guide. Recette dédiée : `pnpm --filter @cecaw/e2e exec playwright test --config=playwright.help.config.ts`.
