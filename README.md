# ConversaScore

ConversaScore évalue la motivation d’un prospect à passer à l’action à partir d’une
conversation écrite ou transcrite. L’application accepte par exemple les échanges
avec un chatbot, les transcriptions d’appels, les fils d’e-mails et les SMS.
Les deux prompts en anglais déduisent le
domaine et l’objectif de chaque échange, quelle que soit la langue de la conversation.
Ils suivent les objections, les hésitations et les engagements du prospect au fil des
messages. Chaque méthode donne une seule évaluation de sa motivation en fin d’échange.

Le fichier [motivation.jsonl](docs/examples/motivation.jsonl) contient 12 exemples
fictifs à importer dans **Data** avec les colonnes `conversation` et `label`.
Les classes proposées illustrent le comportement attendu.

L’application compare deux méthodes.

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

## Utiliser vLLM sur une VM depuis GitHub Pages

Pour une API `/v1/chat/completions`, sélectionnez **OpenAI** dans *Settings*.
Le fournisseur *Local Ollama* utilise l’API native `/api/generate`.
Une page HTTPS bloque les appels directs à une IP publique en HTTP
([contenu mixte](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Mixed_content)).
Autoriser l’origine dans CORS ne suffit pas à chiffrer le trajet jusqu’à la VM.

### Connexion par SSH

1. Limitez l’accès au port TCP 8000 dans Google Cloud. Vérifiez sur la VM que
   `curl http://127.0.0.1:8000/v1/models` donne le nom exact du modèle.
   [vLLM recommande d’isoler le service](https://docs.vllm.ai/en/latest/usage/security/).
2. Sur le PC où se trouve le navigateur, ouvrez un tunnel avec votre compte SSH.
   Remplacez `utilisateur@IP_VM` par votre destination et laissez la fenêtre ouverte.

   ```sh
   ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:18001:127.0.0.1:8000 utilisateur@IP_VM
   ```

   Avec [Google Cloud CLI](https://docs.cloud.google.com/sdk/gcloud/reference/compute/ssh)
   configuré sur le PC, la commande équivalente est
   `gcloud compute ssh NOM_VM --zone=ZONE --project=PROJET -- -N -L 127.0.0.1:18001:127.0.0.1:8000`.
3. Dans un second terminal à la racine du projet, lancez `npm run vllm:proxy`.
   Ce relais écoute uniquement sur `127.0.0.1:18000`. Il accepte les requêtes
   JSON de `https://ba-ch.github.io` pour `POST /v1/chat/completions` et les
   envoie au tunnel sur le port 18001. Il refuse les clés et ne transmet pas les cookies.
4. Dans *Settings → Add connection*, choisissez **OpenAI** et entrez
   `http://127.0.0.1:18000/v1` dans *Base URL*. Copiez le nom exact du modèle
   dans *Model name*, laissez la clé vide et cliquez sur **Test Model & Verify Logprobs**.
   Si le navigateur demande l’accès au réseau local, autorisez-le pour cette page.
   Une fois le test réussi, cliquez sur **Save and use**.
5. Utilisez **Ctrl+C** dans chaque terminal pour arrêter le relais et le tunnel.

Pour tester uniquement le calcul fictif du bouton de vérification sur un serveur
HTTP déjà accessible, lancez `npm run vllm:proxy -- http://IP_VM:8000` à la place
des étapes 2 et 3. **Ce trajet vers la VM est en clair.** Réservez-le aux données
fictives. Ne publiez pas le port 8000 pour effectuer ce test.

Si vous disposez déjà d’une URL HTTPS protégée qui autorise
`https://ba-ch.github.io` dans [la configuration CORS de vLLM](https://docs.vllm.ai/en/latest/cli/serve/),
utilisez directement cette URL terminée par `/v1`, sans relais local.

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
