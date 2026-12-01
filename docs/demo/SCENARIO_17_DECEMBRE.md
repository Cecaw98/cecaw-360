# Scénario de démonstration — 17 décembre 2026

CECAW 360, module 01 : suivi et pilotage des activités terrain. Durée visée : **11 minutes** (10 à 12).
Toutes les données sont **fictives** ; le bandeau « DÉMONSTRATION — DONNÉES FICTIVES » reste visible.

Ce scénario est joué automatiquement, à l'identique, par le test
`tests/e2e/demo/scenario-17-decembre.spec.ts` (projet Playwright `demo`). Chaque exécution régénère
les captures d'écran de `tests/e2e/demo/screenshots/`, qui servent de support de repli.

## 1. Fil conducteur

Une même histoire, du terrain à la Direction, qui répond aux cinq problèmes officiels :

| Problème                                                      | Ce que la démonstration montre                                      | Scénario      |
| ------------------------------------------------------------- | ------------------------------------------------------------------- | ------------- |
| P1 — Sorties prévues et réellement effectuées peu visibles    | mission planifiée, affectée, réalisée et horodatée                  | 2             |
| P2 — Visites et résultats difficiles à vérifier               | position ponctuelle, rapport figé, contre-vérification indépendante | 1, 2, 3       |
| P3 — Comptes rendus tardifs, rédaction au retour              | rapport saisi sur place, sur le téléphone, transmis immédiatement   | 2, 4          |
| P4 — Informations dispersées, peu accessibles à la hiérarchie | rapport consultable aussitôt, tableaux de bord consolidés           | 3, conclusion |
| P5 — Suivi insuffisant des engagements et actions             | promesse enregistrée (jamais un paiement), action de suivi          | 4             |

## 2. Matériel et comptes

- **Poste de présentation** : navigateur sur l'application web `http://localhost:3000`.
- **Téléphone** (ou fenêtre de navigateur en affichage mobile 360 × 740) : PWA `http://localhost:3001`,
  avec la **localisation autorisée** pour le navigateur.
- Mot de passe : celui de `DEMO_PASSWORD` du poste (voir `README_DEMO.md`).

| Rôle dans l'histoire     | Compte    | Écran                                    |
| ------------------------ | --------- | ---------------------------------------- |
| Agent terrain            | `AGT-001` | téléphone                                |
| Chef d'agence            | `CHF-01`  | web                                      |
| Superviseur (contrôleur) | `SUP-01`  | web, puis téléphone                      |
| Agent de recouvrement    | `REC-01`  | téléphone, puis web                      |
| Direction générale       | `DG-01`   | web                                      |
| Agent d'une autre agence | `AGT-004` | téléphone (contrôle négatif, facultatif) |

Astuce : ouvrir à l'avance une fenêtre par compte (fenêtres privées distinctes) pour éviter les
connexions en direct.

## 3. Préparation (D-032)

Les chiffres de recouvrement sont calculés sur les 30 jours qui précèdent le jour de la présentation.
La base DEMO doit donc être réinitialisée et ensemencée **le matin même** (ou la veille au soir, en
ancrant au 17).

**Le 16/12 au soir ou le 17/12 au matin**, sur le poste de démonstration :

```bash
# .env : APP_MODE=DEMO et DEMO_ANCHOR_DATE=2026-12-17
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:reset:demo        # refuse toute base qui n'est pas la base DEMO
pnpm db:seed
pnpm demo:check           # tous les contrôles doivent être ✅, dont 120 / 75 / 48 / 45
pnpm build
pnpm dev                  # web 3000, mobile 3001, API 4000
```

Puis vérifier :

- `http://localhost:4000/api/v1/health` répond ;
- le bandeau « DÉMONSTRATION » est visible sur le web et sur le téléphone ;
- `REC-01` voit, dans « Aujourd'hui », deux visites de recouvrement à 9 h et 11 h ;
- le tableau de bord Recouvrement de `DG-01` affiche **62,5 % / 40 % / 45**.

**Répétition complète automatisée** (sur la base de TEST, sans toucher à la base DEMO) :

```bash
pnpm test:e2e:demo
```

## 4. Déroulé

### Introduction (30 s)

> « CECAW 360 relie ce qui se passe sur le terrain à ce que voit la hiérarchie : qui est sorti, où,
> pour quoi faire, avec quel résultat, et ce qu'il reste à faire. Tout ce que vous allez voir est
> calculé à partir des données saisies ; aucun chiffre n'est écrit à la main. »

### Scénario 1 — L'agent enregistre un prospect et son lieu (1 min 30)

**Téléphone, `AGT-001`.**

1. Écran « Aujourd'hui » : les missions du jour de l'agent.
2. Onglet « Prospect + » : saisir _Ebogo Clarisse_, nom commercial _Boutique Ebogo_, activité
   _Vente de tissus_, repère _Marché Sandaga, allée 4_.
3. « Enregistrer ma position actuelle » : la position est **captée une fois**, avec sa précision.
4. « Enregistrer le prospect » : l'écran « Synchro » confirme que le serveur a bien reçu l'opération.

> Message : la position est **ponctuelle**, prise au moment de la saisie ; il n'y a **aucun suivi
> continu** de l'agent. Hors réseau, la saisie reste sur le téléphone et n'est jamais annoncée comme
> transmise avant la confirmation du serveur.

### Scénario 2 — Le chef d'agence planifie, l'agent réalise la visite (3 min)

**Web, `CHF-01`.**

1. « Missions » → nouvelle mission : type _Visite de prospection_, rechercher _Boutique Ebogo_,
   aujourd'hui, créneau en cours, agent `AGT-001`, objet _Prospection Boutique Ebogo_.
2. « Créer la mission » : référence `MIS-…`, statut « Affectée ».

**Téléphone, `AGT-001`.**

3. La mission apparaît dans « Aujourd'hui » → « Accepter la mission » → « Démarrer la visite ».
4. Remplir le formulaire de prospection : visite réalisée, le prospect lui-même, observations,
   activité, besoin _Crédit fonds de roulement_, intérêt _Chaud_, prochaine étape _Rendez-vous en agence_.
5. « Terminer la visite » → « Soumettre le rapport » : **« Rapport transmis et figé »**.

> Message (P1, P3) : la sortie était prévue, elle est réalisée, horodatée et rapportée **sur place**.
> Trois horodatages distincts sont conservés : saisie sur le téléphone, réception, synchronisation.

**Facultatif — contrôle négatif** : `AGT-004` (autre agence) colle l'adresse de la mission :
« Mission introuvable ou hors de votre périmètre. »

### Scénario 3 — Le superviseur contre-vérifie ; une divergence apparaît (2 min 30)

**Web, `SUP-01`.**

1. « Rapports » → le rapport de la Boutique Ebogo : **figé**, empreinte SHA-256 vérifiée ; aucune
   modification possible, seulement des addenda.
2. « Contre-vérifier » → contrôleur `SUP-01` (l'agent auteur n'est **pas** proposé : pas
   d'auto-contrôle) → « Créer la contre-visite ».

**Téléphone, `SUP-01`.**

3. Ouvrir la contre-visite : le constat de l'agent **n'est pas affiché** (indépendance).
4. Saisir son propre constat : visite réalisée, observations _« la gérante dit n'avoir aucun projet
   de crédit à court terme »_, lieu conforme _Oui_, conclusion _partiellement confirmé_, intérêt _Froid_.
5. Soumettre.

**Web, `SUP-01`.**

6. La comparaison s'affiche : **« Divergente »**, la ligne _Niveau d'intérêt_ est _Divergent_ (Chaud
   contre Froid) ; le rapport initial est **« Inchangé (empreinte vérifiée) »**. La gravité de l'écart
   est fixée par l'encadrement, jamais automatiquement.

> Message (P2) : la vérification est indépendante et n'écrase jamais le constat initial.
>
> **À anticiper** : la ligne « Présence sur le lieu » indique « Position non déterminable ». Le lieu du
> prospect, créé le jour même par l'agent, n'est pas encore _vérifié_ ; la distance n'est calculée que
> par rapport à un lieu vérifié (D-015). C'est voulu : aucune conclusion, et jamais de qualification
> de fraude, sans référence fiable.

### Scénario 4 — Visite de recouvrement avec promesse de paiement (2 min)

**Téléphone, `REC-01`.**

1. « Aujourd'hui » : la visite de 9 h, chez un débiteur **déjà contacté** dans la période.
2. Démarrer, remplir : tentative _Oui_, contact effectif _Oui_, promesse _Oui_, montant _25 000 FCFA_,
   date dans une semaine, prochaine action _Relance téléphonique_, actions à poursuivre _« Rappeler le
   débiteur la veille de l'échéance »_.
3. Soumettre : « Rapport transmis et figé ».

**Web, `REC-01`.**

4. « Recouvrement » → onglet « Promesses de paiement » : la promesse est **« Enregistrée »**. Elle
   deviendra « À VÉRIFIER » à l'échéance ; seul un tiers, sur la base d'un relevé, peut la déclarer
   honorée.
5. « Actions à suivre » : l'action de relance issue du rapport, avec son échéance.

> Message (P5) : **une promesse n'est jamais un paiement**. Et parce que ce débiteur était déjà
> contacté, la couverture **ne bouge pas** : chaque débiteur n'est compté qu'une fois.

### Conclusion — La Direction (1 min 30)

**Web, `DG-01`.**

1. « Accueil » : tableau de bord consolidé (missions planifiées, réalisées, en retard, rapports,
   actions, contre-visites, évolution).
2. « Tableau de bord Recouvrement » :

   | Indicateur                  | Valeur attendue | Calcul affiché |
   | --------------------------- | --------------- | -------------- |
   | K06 — Débiteurs avec action | **62,5 %**      | 75 / 120       |
   | K07 — Débiteurs contactés   | **40 %**        | 48 / 120       |
   | K08 — Débiteurs sans action | **45**          | sur 120        |

   Chaque carte affiche sa formule, son numérateur, son dénominateur, sa période, son périmètre et sa
   source. Une donnée absente s'affiche « DONNÉES NON DISPONIBLES », jamais 0.

3. Retour à l'accueil → tuile « Missions en retard » : la liste des missions nécessitant une
   intervention.

> Message (P4) : la Direction voit la même réalité que le terrain, filtrée selon ses habilitations,
> sans ressaisie.

## 5. Plan de repli

| Incident                              | Repli                                                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Pas de réseau / Wi-Fi instable        | tout tourne en local (`localhost`) ; aucun service externe n'est nécessaire, sauf le fond de carte OpenStreetMap (liste en repli) |
| Localisation refusée sur le téléphone | le rapport reste possible, l'absence de GPS est motivée et signalée (« GPS indisponible ») ; le dire                              |
| Écran ou étape qui échoue             | passer aux captures `tests/e2e/demo/screenshots/` (01 à 14, dans l'ordre du scénario)                                             |
| Chiffres différents de 62,5 / 40 / 45 | base non ancrée au jour : relancer la préparation (section 3) ; sinon montrer `pnpm demo:check`                                   |
| Connexion refusée                     | vérifier `DEMO_PASSWORD` ; `pnpm db:seed` réaligne et déverrouille les comptes                                                    |

## 6. Contrôles de la répétition

À chaque répétition, noter dans `docs/testing/RECETTE_MVP.md` (section « Répétition du … ») :
scénarios réussis, chiffres pédagogiques, points de la Definition of Done non satisfaits, risques et
décision GO / NO-GO.
