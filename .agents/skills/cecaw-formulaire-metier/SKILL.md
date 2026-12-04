---
name: cecaw-formulaire-metier
description: Créer ou faire évoluer un formulaire métier versionné de CECAW 360 (FORM_PROSPECTION, FORM_RECOVERY_VISIT, etc.) sans modifier le moteur de missions ni altérer les rapports historiques.
---

# Formulaire métier versionné CECAW 360

Formulaires de référence : FORM_PROSPECTION, FORM_CREDIT_FIELD, FORM_POST_DISBURSEMENT, FORM_RECOVERY_VISIT, FORM_GUARANTEE_LOCATION, FORM_MOBILE_SAVINGS_CONTROL, FORM_COUNTER_VERIFICATION.

Principe : le moteur de missions/visites/rapports est générique. Un formulaire est une **donnée versionnée**, pas du code spécifique dans le moteur.

## 1. Définir le schéma

- Fichier : `packages/shared/src/schemas/forms/<code>.v<N>.ts`.
- Exporter : `code`, `version` (entier), `missionDomain`, un schéma Zod `payloadSchema`, et une description UI (`fields[]` : `code`, libellé FR, type, obligatoire, options, aide, section).
- Chaque `field.code` est stable et unique dans le formulaire : il sert à la comparaison des constats (VerificationDiscrepancy.fieldCode).
- Inclure les champs communs de visite (personne rencontrée, résultat, observations, actions à poursuivre) via un fragment partagé `commonVisitFields`, pas par copier-coller.
- Champs spécifiques recouvrement : distinguer `contactAttempted` et `contactEffective` ; la promesse de paiement est une sous-structure (montant Decimal en chaîne, date promise) qui crée une PaymentPromise RECORDED, jamais un paiement.
- Ne jamais ajouter de champ qui modifierait un solde ou enregistrerait un encaissement.

## 2. Enregistrer la version

- Ajouter le formulaire au registre `packages/shared/src/schemas/forms/index.ts` (map `code -> { [version]: def }`).
- Le seed (ou un endpoint admin) crée/actualise la ligne `FormTemplate` (code, version, schemaJson, active).
- **Évolution** : toute modification de champ = nouvelle version N+1. Ne jamais éditer une version déjà utilisée par un rapport. Désactiver l'ancienne (`active=false`) sans la supprimer.
- `MissionType.formTemplateId` pointe vers la version active ; un Report garde `formTemplateId` + `formVersion` de sa création.

## 3. Validation

- Côté API : à la soumission, valider `payloadJson` avec le schéma de **la version attachée au rapport**, pas la version active.
- Côté mobile : même schéma Zod (import depuis `packages/shared`) via React Hook Form + zodResolver ; brouillon autorisé incomplet, soumission exige un payload valide.
- Messages d'erreur en français, champ par champ.

## 4. Rendu

- Le rendu mobile et web se fait par un composant générique `DynamicForm` piloté par `fields[]` ; pas de page codée à la main par formulaire.
- Les types de champ supportés doivent rester dans une liste fermée (text, textarea, number, decimal, date, select, multiselect, boolean, phone, gps, photo). Ajouter un type = modifier `DynamicForm` + tests, et le documenter.
- Le PDF / l'impression du rapport utilise la même description `fields[]` et la version figée.

## 5. Contre-vérification

- FORM_COUNTER_VERIFICATION réutilise les `field.code` du formulaire initial pour les champs comparables, afin que la vue CONSTAT INITIAL | CONSTAT SUPERVISEUR | ÉCART s'aligne automatiquement.

## 6. Tests

- Payload valide accepté, payload incomplet refusé à la soumission (mais accepté en brouillon).
- Un rapport soumis en v1 reste valide et lisible après publication de v2.
- Le rendu `DynamicForm` affiche tous les champs obligatoires.

Terminer par `cecaw-garde-fous-metier`.
