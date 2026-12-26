<<<<<<< HEAD
# Scoring d'intention commerciale par logprobs

Application web 100 % statique qui évalue l'intention d'achat d'un prospect dans
une conversation `bot:` / `user:`. Deux méthodes sont comparées :

1. **Méthode 1 (référence)** : une note **0-9** demandée en un seul token,
   convertie en score 0-100 par l'espérance sur `top_logprobs`.
2. **Méthode 2 (contrôle)** : une classe **A/B/C** avec `argmax` et probabilité
   renormalisée de la lettre retenue.

La cascade fixe conserve les accords et envoie les prédictions opposées en révision.
Pour deux classes voisines, elle utilise la méthode 1 si sa marge atteint le seuil τ.
Sinon, elle combine les probabilités des deux méthodes avec le poids w.
Les paramètres de `src/fusionParams.json` sont provisoires jusqu’à la validation.

Utilisez deux exports JSON annotés et distincts. La première commande enregistre les paramètres
sur le jeu de validation. La seconde évalue le jeu de test sans modifier ces paramètres.

```sh
npm run fusion:validate -- validation.json
npm run fusion:evaluate -- test.json
```

L'évaluation (AUC, Brier, ECE, macro-F1, matrice de confusion, fiabilité,
kappa pondéré) s'affiche dès qu'une colonne `label` est présente, avec des
intervalles à 95 % par bootstrap (seed fixée).

## Installation

```bash
npm install
```

## Lancement local

```bash
npm run dev
```

L'application s'ouvre sur http://localhost:5173.

## Tests

```bash
npm test
```

## Build

```bash
npm run build
```

## Déploiement GitHub Pages

Le workflow `.github/workflows/deploy.yml` construit l'application à chaque
push sur `main` et publie `dist/` sur GitHub Pages. Il définit
`VITE_BASE=/<nom-du-dépôt>/` pour que les assets soient servis depuis le
sous-chemin GitHub Pages. Pour un domaine personnalisé, laisser `VITE_BASE=/`.

Activez GitHub Pages dans *Settings → Pages → Source : GitHub Actions*.

## Sécurité de la clé API

- La clé API est saisie dans **l'onglet Paramètres**, stockée par défaut en
  `sessionStorage` (effacée à la fermeture de l'onglet). Case
  « mémoriser sur cet appareil » pour passer en `localStorage`, bouton
  « effacer la clé » à tout moment.
- **La clé est visible côté navigateur.** Utilisez une clé dédiée avec
  **plafond de dépense**, ou pointez l'« URL de base » vers un **proxy
  personnel** qui garde la vraie clé côté serveur.
- Les conversations sont envoyées **directement** depuis le navigateur vers
  le fournisseur configuré. **Anonymisez les données avant envoi** (onglet
  Données : e-mails, téléphones, regex personnalisées).

## Pré-requis fournisseur

- API compatible OpenAI (`POST {baseUrl}/chat/completions`).
- Support de `logprobs: true` et `top_logprobs: 20`.
- **CORS** autorisé pour les appels navigateur. Sinon : passer par un proxy.
- Choisissez entre `max_tokens` et `max_completion_tokens` selon le modèle.

Le bouton **« Tester la connexion »** vérifie tous ces points et affiche un
message clair en cas d'échec (CORS, clé invalide, logprobs non supportés).

## Structure du projet

```
src/
  prompts/
    v1.txt          # prompt système méthode 1 (0-9) — à utiliser tel quel
    abc.txt         # prompt système méthode 2 (A/B/C) — à utiliser tel quel
  llm.ts            # client chat/completions isolé (mockable)
  scoring.ts        # extraction chiffres + espérance + classes
  metrics.ts        # AUC, Brier, ECE, macro-F1, kappa, confusion
  bootstrap.ts      # IC 95 % et comparaisons appariées
  parse.ts          # parseConversation, étiquettes
  anonymize.ts      # masquage e-mails, téléphones, regex
  cache.ts          # IndexedDB, clé SHA-256
  queue.ts          # concurrence limitée + annulation
  storage.ts        # session/localStorage pour paramètres
  csv.ts            # export CSV
  ui/               # onglets Paramètres, Données, Scoring, Résultats, Erreurs
tests/              # vitest, sans réseau, fetch mocké
.github/workflows/deploy.yml
```

Les calculs sont séparés des appels réseau : `results.json` peut être exporté
puis ré-importé pour ré-évaluer hors ligne.

## Notes méthodologiques

- Les **seuils UI (33 / 66)** s'appliquent au score 0-100 ; la **masse de probabilité de la classe** de la
  méthode 1 somme les probabilités des chiffres dans les plages fixes **0-3,
  4-6, 7-9**. Les deux peuvent s'écarter si l'utilisateur modifie les seuils.
- Les seuils ne sont jamais **optimisés sur les données** (33 / 66 en référence).
- Avec un petit échantillon, les intervalles sont larges : l'évaluation est
  **exploratoire**. N'ajustez pas les prompts puis ne réévaluez pas sur les
  mêmes données.

## Commandes

```bash
npm install
npm run dev
npm test
npm run build
```
=======
# Pure-llm-lead-prediction-
>>>>>>> 425c4970896fa231a1c430eb75a59af648790ae4
