---
name: cecaw-repetition-demo
description: Préparer et répéter la démonstration CECAW 360 du 17 décembre 2026 : réinitialiser la base DEMO, jouer les 4 scénarios de bout en bout, vérifier les chiffres et produire un rapport go / no-go.
---

# Répétition de la démonstration du 17 décembre

Référence : `docs/demo/SCENARIO_17_DECEMBRE.md` (10 à 12 minutes).

## 1. Environnement propre

1. Vérifier `APP_MODE=DEMO` et la base ciblée (refuser sinon).
2. Vérifier les ports (web 3000, mobile 3001, API 4000, PostgreSQL 5432) ; si l'un est occupé, le signaler plutôt que tuer un processus inconnu.
3. `docker compose up -d` (PostgreSQL), puis :

```
pnpm install --frozen-lockfile
pnpm db:reset:demo
pnpm db:seed
pnpm build
pnpm dev
```

4. Contrôler `GET /api/v1/health` et la présence du bandeau « DÉMONSTRATION » sur web et mobile.

## 2. Jouer les scénarios (Playwright `tests/e2e/demo/`)

Un spec par scénario, en viewport mobile (ex. 360×740) pour la PWA et desktop pour le web :

- **S1** Agent : créer un prospect, capturer sa localisation (géolocalisation simulée via `context.setGeolocation`).
- **S2** Chef d'agence planifie et affecte une mission → l'agent la voit dans `/today`, check-in GPS, formulaire, photo, check-out, soumission → statut SYNCED ; une coupure réseau simulée en cours de saisie ne crée pas de doublon.
- **S3** Superviseur consulte le rapport figé, crée la contre-vérification, saisit un constat divergent → la vue de comparaison affiche au moins un écart DIVERGENT ; le rapport initial est inchangé.
- **S4** Agent recouvrement visite un débiteur, enregistre une promesse → statut RECORDED/PENDING_VERIFICATION, jamais « honorée » ; l'action apparaît dans `/actions`.
- **Conclusion** Direction : tableau de bord consolidé et recouvrement ; K06/K07/K08 du jeu pédagogique = 62,5 % / 40 % / 45 ; liste des missions nécessitant une intervention non vide.
- Contrôle négatif : un agent d'une autre agence reçoit 403/404 sur la mission du scénario.

Capturer une capture d'écran par étape clé dans `tests/e2e/demo/screenshots/` pour le support de présentation.

## 3. Répétabilité

Relancer `db:reset:demo` + seed + scénarios une seconde fois : mêmes résultats, mêmes chiffres. Si une date relative rend un écran vide (« missions du jour »), corriger `DEMO_ANCHOR_DATE` ou le seed, pas le code applicatif.

## 4. Vérifications hors-ligne et poste de démo

- Test sur petite résolution et en Android Chrome réel si disponible (sinon le noter).
- Temps de chargement élémentaire des écrans principaux (< 3 s en local, à noter).
- Pas d'erreur console bloquante.
- Exports : PDF de mission et CSV des actions échues générés, avec institution, périmètre, date, période, auteur et source.

## 5. Rapport go / no-go

Ajouter à `docs/testing/RECETTE_MVP.md` :

```
## Répétition du <date>
Environnement : …
Scénarios : S1 ✅/❌ · S2 … · S3 … · S4 … · Conclusion …
Chiffres pédagogiques : 62,5 % / 40 % / 45 → conformes ?
Définition of Done (22 points) : liste des points non satisfaits
Risques pour le 17/12 et plan de repli (ex. captures, vidéo, données pré-synchronisées)
Décision : GO / NO-GO / GO sous réserve
```

Ne jamais marquer un scénario ✅ s'il n'a pas été réellement exécuté. Mettre à jour la commande `pnpm demo:check` pour qu'elle reproduise automatiquement les points 1 à 3.

Indiquer en fin de rapport le nombre de jours restants avant le 17 décembre 2026 et les correctifs prioritaires.
