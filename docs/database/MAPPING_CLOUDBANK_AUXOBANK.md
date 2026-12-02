# Contrat de données des imports — CLOUDBANK et AUXOBANK

**Statut : provisoire, à valider avec la DSI de CECAW FINANCE S.A.** Décision de référence : D-029.

CECAW 360 ne lit jamais directement les bases de CLOUDBANK (clients classiques) ni d'AUXOBANK
(Épargne mobile, collecte journalière) et n'y écrit jamais. Il reçoit des **extractions** (fichiers),
contrôlées puis importées en lecture seule.

Les noms de colonnes ci-dessous appartiennent à **CECAW 360**. Ce ne sont **pas** les noms des tables
ou des colonnes de CLOUDBANK ou d'AUXOBANK, qui ne nous ont pas été communiqués et n'ont pas été
inventés (§1.6, règle 11). La colonne « Origine dans le système source » est à remplir par la DSI.

## 1. Déroulement

1. L'exploitant (profil **Administrateur IT**, permission `import:execute`) choisit le système
   source, le type de données, la date d'arrêté de l'extraction et le fichier.
2. **Vérification** (`POST /api/v1/imports/preview`) : rien n'est enregistré. L'écran indique les
   lignes à créer, à mettre à jour et à rejeter, avec le motif de chaque rejet.
3. **Import** (`POST /api/v1/imports/execute`), en une seule transaction :
   - les lignes valides sont créées, ou mises à jour sur la clé (système source, identifiant source) ;
   - les lignes invalides sont enregistrées comme rejets ; elles ne peuvent plus être modifiées ;
   - un lot (`ImportBatch`) conserve le nom du fichier, son empreinte SHA-256, les comptes et l'auteur ;
   - l'événement est inscrit au journal d'audit (`IMPORT_EXECUTED`), avec les comptes seulement.
4. Consultation (`GET /api/v1/imports`, `/imports/:id`, `/imports/:id/rejects`) : Administrateur IT,
   Administrateur fonctionnel, Contrôle et audit.

## 2. Garanties

| Garantie                                    | Mise en œuvre                                                                                                                                        |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Un même fichier ne s'importe qu'une fois    | unicité (source, type de données, SHA-256 du contenu) ; un second import est refusé (409)                                                            |
| Aucune suppression                          | une ligne absente du fichier ne supprime rien en base                                                                                                |
| Pas d'écrasement par des données anciennes  | une ligne dont la date d'arrêté est antérieure à celle déjà en base est rejetée (`STALE_DATA`)                                                       |
| Snapshot historique intangible              | une ligne déjà présente dans le snapshot de la même date est rejetée, jamais remplacée                                                               |
| Pas de date future                          | date d'arrêté postérieure au jour courant (Douala) : fichier refusé                                                                                  |
| Périmètre d'agence                          | une ligne d'une agence hors du périmètre de l'exploitant est rejetée ; un rejet n'est montré qu'aux utilisateurs dont le périmètre couvre son agence |
| Montants exacts                             | montants conservés en décimal (jamais en nombre flottant)                                                                                            |
| Mode DEMO                                   | un fichier qui ne se déclare pas fictif est refusé                                                                                                   |
| Aucun changement de rattachement silencieux | changement d'agence d'un client ou de client d'un crédit : ligne rejetée, à traiter manuellement                                                     |

## 3. Format des fichiers

- **CSV** : UTF-8 (BOM accepté), séparateur `;`, première ligne d'en-tête avec les noms de colonnes
  ci-dessous, guillemets doubles autorisés autour d'un champ (`""` pour un guillemet). Pas de retour à
  la ligne à l'intérieur d'un champ.
- **JSON** : `{ "donnees_fictives": true, "lignes": [ { "colonne": "valeur", … } ] }`.
- **Mode DEMO** : un fichier CSV doit commencer par la ligne `# DONNEES FICTIVES` ; un fichier JSON
  doit porter `"donnees_fictives": true`.
- Limites : 5 000 lignes et 4 Mo par fichier.
- Montants : chiffres, 2 décimales au plus, point ou virgule décimale, espaces de milliers acceptés
  (`1 250 000,50`). Jours de retard : entier positif.
- Une colonne inconnue ou une colonne obligatoire absente fait refuser le fichier entier.

## 4. Colonnes

### 4.1. Clients (`CLIENT`) → table `ClientReference`

| Colonne CECAW 360    | Obligatoire | Contenu                                                            | Champ CECAW 360  | Origine dans le système source                  |
| -------------------- | ----------- | ------------------------------------------------------------------ | ---------------- | ----------------------------------------------- |
| `identifiant_client` | oui         | identifiant du client dans le système source (64 car.)             | `sourceClientId` | à définir (DSI)                                 |
| `code_agence`        | oui         | code d'agence CECAW 360 (ex. `AG-01`)                              | `agencyId`       | à définir : table de correspondance des agences |
| `nom`                | oui         | nom affiché (200 car.)                                             | `displayName`    | à définir                                       |
| `type_client`        | oui         | libellé du type de client (50 car.), repris tel quel               | `clientType`     | à définir                                       |
| `telephone`          | non         | téléphone (30 car.)                                                | `phone`          | à définir                                       |
| `statut`             | oui         | statut du client dans le système source (30 car.), repris tel quel | `status`         | à définir                                       |

### 4.2. Crédits (`LOAN`) → table `LoanReference`

Le client doit avoir été importé auparavant pour la même source. L'agence du crédit est celle du client.

| Colonne CECAW 360    | Obligatoire | Contenu                                     | Champ CECAW 360      | Origine dans le système source |
| -------------------- | ----------- | ------------------------------------------- | -------------------- | ------------------------------ |
| `identifiant_credit` | oui         | identifiant du crédit (64 car.)             | `sourceLoanId`       | à définir                      |
| `identifiant_client` | oui         | identifiant source du client emprunteur     | `clientId`           | à définir                      |
| `encours`            | oui         | encours à la date d'arrêté                  | `outstandingBalance` | à définir                      |
| `statut_credit`      | oui         | statut du crédit (30 car.), repris tel quel | `loanStatus`         | à définir                      |
| `jours_retard`       | oui         | nombre de jours de retard                   | `daysPastDue`        | à définir                      |

### 4.3. Snapshot des débiteurs (`DEBTOR_SNAPSHOT`) → table `DebtorSnapshot`

Une ligne par crédit en impayé à la date d'arrêté. Le crédit doit avoir été importé auparavant. Le
snapshot alimente la couverture des débiteurs (K06 à K08) : c'est le **snapshot le plus récent** qui
est retenu, toutes agences confondues (D-019). Un snapshot partiel (une seule agence) à une date plus
récente rendrait donc les autres agences « DONNÉES NON DISPONIBLES ». Les extractions doivent couvrir
toutes les agences à chaque date d'arrêté.

| Colonne CECAW 360    | Obligatoire | Contenu                                          | Champ CECAW 360                     | Origine dans le système source                             |
| -------------------- | ----------- | ------------------------------------------------ | ----------------------------------- | ---------------------------------------------------------- |
| `identifiant_credit` | oui         | identifiant source du crédit                     | `loanId` (client et agence déduits) | à définir                                                  |
| `montant_impaye`     | oui         | montant impayé à la date d'arrêté                | `overdueAmount`                     | à définir                                                  |
| `jours_retard`       | oui         | jours de retard                                  | `daysPastDue`                       | à définir                                                  |
| `classification`     | oui         | classe de risque (50 car.), reprise telle quelle | `classification`                    | à définir : CECAW 360 n'invente aucune règle de classement |

### 4.4. Garanties (`GUARANTEE`) → table `GuaranteeReference` (D-041)

Une ligne par garantie, rattachée à un crédit déjà importé de la même source. Mise à jour sur la clé
(source, `identifiant_garantie`) ; jamais de suppression. Les garanties déclarées sur le terrain
(source `CECAW360`) ne sont jamais fusionnées avec celles-ci, même si elles décrivent le même bien.
Aucune valeur de garantie n'est importée : le modèle n'en prévoit pas (D-041).

| Colonne CECAW 360                 | Obligatoire | Contenu                                      | Champ CECAW 360     | Origine dans le système source |
| --------------------------------- | ----------- | -------------------------------------------- | ------------------- | ------------------------------ |
| `identifiant_garantie`            | oui         | identifiant source de la garantie (64 car.)  | `sourceGuaranteeId` | à définir                      |
| `identifiant_credit`              | oui         | identifiant source du crédit garanti         | `loanId`            | à définir                      |
| `type_garantie`                   | oui         | libellé du type (50 car.), repris tel quel   | `guaranteeType`     | à définir                      |
| `description`                     | non         | description du bien (500 car.)               | `description`       | à définir                      |
| `adresse`                         | non         | adresse du bien (300 car.)                   | `addressText`       | à définir                      |
| `identifiant_client_proprietaire` | non         | client propriétaire du bien, s'il est client | `ownerClientId`     | à définir                      |

### 4.5. Cautions (`GUARANTOR`) → table `GuarantorReference` (D-041)

| Colonne CECAW 360     | Obligatoire | Contenu                                      | Champ CECAW 360     | Origine dans le système source |
| --------------------- | ----------- | -------------------------------------------- | ------------------- | ------------------------------ |
| `identifiant_caution` | oui         | identifiant source de la caution (64 car.)   | `sourceGuarantorId` | à définir                      |
| `identifiant_credit`  | oui         | identifiant source du crédit cautionné       | `loanId`            | à définir                      |
| `nom`                 | oui         | nom de la caution (200 car.)                 | `name`              | à définir                      |
| `telephone`           | non         | téléphone (30 car.)                          | `phone`             | à définir                      |
| `description`         | non         | lien avec l'emprunteur, précision (500 car.) | `description`       | à définir                      |

## 5. Codes de rejet

| Code                  | Motif                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `REQUIRED_FIELD`      | champ obligatoire vide                                                                       |
| `INVALID_FORMAT`      | montant, nombre de jours ou longueur non conforme                                            |
| `DUPLICATE_IN_FILE`   | identifiant présent plusieurs fois dans le fichier (les occurrences suivantes sont rejetées) |
| `UNKNOWN_AGENCY`      | code d'agence inconnu                                                                        |
| `AGENCY_OUT_OF_SCOPE` | agence hors du périmètre de l'exploitant                                                     |
| `AGENCY_CHANGED`      | client déjà rattaché à une autre agence                                                      |
| `UNKNOWN_CLIENT`      | client inconnu pour cette source                                                             |
| `CLIENT_CHANGED`      | crédit déjà rattaché à un autre client                                                       |
| `UNKNOWN_LOAN`        | crédit inconnu pour cette source                                                             |
| `SNAPSHOT_ROW_EXISTS` | crédit déjà présent dans le snapshot de cette date                                           |
| `STALE_DATA`          | données en base plus récentes que la date d'arrêté                                           |
| `LOAN_CHANGED`        | garantie ou caution déjà rattachée à un autre crédit (D-041)                                 |
| `UNKNOWN_OWNER`       | client propriétaire d'une garantie inconnu pour cette source (D-041)                         |

Refus du fichier entier (422) : `EMPTY_FILE`, `INVALID_HEADER`, `INVALID_JSON`, `TOO_MANY_ROWS`,
`FILE_TOO_LARGE`, `NOT_FICTITIOUS`, `FUTURE_SNAPSHOT`.

## 6. Fichiers d'exemple (fictifs)

`docs/demo/imports/` : `DEMO_CLOUDBANK_clients.csv` (une ligne volontairement rejetée, agence
`AG-99`), `DEMO_CLOUDBANK_credits.csv`, `DEMO_CLOUDBANK_snapshot_debiteurs.csv`,
`DEMO_AUXOBANK_clients.json`. À importer dans cet ordre (clients, crédits, snapshot), avec une date
d'arrêté **antérieure** au dernier snapshot de démonstration, pour ne pas modifier les chiffres du
jeu pédagogique (62,5 % / 40 % / 45).

## 7. Restant à établir avec la DSI

- Correspondance de chaque colonne avec les champs réels de CLOUDBANK et d'AUXOBANK.
- Table de correspondance des codes d'agence.
- Rapprochement d'un même client présent dans les deux systèmes (`ClientCrossReference`, hors import
  pour le MVP).
- Garanties et cautions (hors import pour le MVP, D-029).
- Mode de transfert des fichiers, fréquence, et durée de conservation des rejets (qui peuvent
  contenir des données personnelles).
