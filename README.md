# Scoring d'intention commerciale par logprobs

Application web 100 % statique qui évalue l'intention d'achat d'un prospect dans
une conversation `bot:` / `user:`. Deux méthodes sont comparées :

1. **Méthode 1 (référence)** : une note **1-9** demandée en un seul token,
   avec une probabilité par classe obtenue en additionnant les probabilités des chiffres de chaque plage. La classe ayant le total le plus élevé est retenue et son pourcentage donne le score.
2. **Méthode 2 (contrôle)** : une classe **A/B/C** avec `argmax` et probabilité
   renormalisée de la lettre retenue.

La cascade fixe conserve les accords et envoie les prédictions opposées en révision.
Pour deux classes voisines, elle combine toujours les probabilités des deux méthodes avec le poids w.
Les deux méthodes s’exécutent indépendamment. Une prédiction manquante entraîne une révision sans écart calculé. Les lignes vides ou mal structurées restent dans les résultats avec le statut `invalid`, sans appel au modèle.

La **couverture globale** divise le nombre de décisions automatiques par toutes les conversations soumises, y compris les erreurs et les révisions. La **couverture sur cas valides** utilise uniquement les conversations traitées avec succès par les deux méthodes. Les comparaisons appariées utilisent les décisions automatiques disposant d’une annotation humaine.

Le protocole de `src/protocol.ts` lit le poids dans `src/fusionParams.json` (0,5 par défaut). Le rapport, les ablations et les comparaisons entre fournisseurs utilisent le même poids. Le test de biais et le bootstrap utilisent une graine de 42. Les empreintes des prompts et les identifiants de modèle communiqués par le fournisseur figurent dans les exports détaillés.

### Validation facultative du poids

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
  le fournisseur configuré. Le masquage local des e-mails, téléphones et noms probables est actif par défaut. La détection des noms est approximative. Vérifiez l’aperçu et complétez les règles pour vos données avant tout envoi.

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
    v1.txt          # prompt système méthode 1 (1-9) — à utiliser tel quel
    abc.txt         # prompt système méthode 2 (A/B/C) — à utiliser tel quel
  llm.ts            # client chat/completions isolé (mockable)
  scoring.ts        # extraction des chiffres et sommes par classe
  metrics.ts        # AUC, Brier, ECE, macro-F1, kappa, confusion
  bootstrap.ts      # IC 95 % et comparaisons appariées
  parse.ts          # parseConversation, étiquettes
  anonymize.ts      # masquage e-mails, téléphones, noms probables, regex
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

- La méthode 1 additionne les probabilités des chiffres **1–3** (cold), **4–6** (warm) et **7–9** (hot). Si les totaux sont 35 %, 45 % et 20 %, elle prédit **warm** avec un score de **45**, même si le chiffre le plus probable est 2.
- L’import JSON recalcule la méthode 1 et la fusion à partir des probabilités enregistrées.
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
