import sample from '../../docs/examples/motivation.jsonl?raw';
import { downloadBlob } from '../csv';
import { text } from './language';
import type { TabId } from './tabs';

export function renderGuide(host: HTMLElement, openTab: (tab: TabId) => void): void {
  const active = host.querySelector('.guide')?.classList.contains('active');
  host.innerHTML = text(`
    <section class="tab guide" data-tab="guide" lang="en" aria-labelledby="guide-title">
      <h2 id="guide-title">User guide</h2>
      <p>ConversaScore tracks how a prospect’s motivation changes throughout a conversation and scores their
        readiness to act at the end. Both methods interpret the exchange in the context of its domain.</p>
      <p>You can analyze any conversation in text form, including chatbot conversations, phone call transcripts,
        email threads and SMS exchanges. Transcribe audio recordings before importing them.</p>
      <button class="secondary" type="button" id="guide-example">Download an annotated example (JSONL)</button>
      <p class="guide-note">To try the app with this fictional dataset, open <strong>Data</strong> and select
        <code>conversation</code> as the conversation column and <code>label</code> as the human label column.</p>
      <ol class="guide-steps">
        <li class="panel">
          <h3>Connect a model</h3>
          <p>In <strong>Settings</strong>, choose a provider, base URL and model. Click
            <strong>Test Model &amp; Verify Logprobs</strong> to check that the model returns the required token
            probabilities, then click <strong>Save and use</strong>.</p>
          <button class="secondary" type="button" data-guide-target="settings">Open Settings</button>
        </li>
        <li class="panel">
          <h3>Import conversations and annotations</h3>
          <p>Use one row per conversation. In the conversation cell, put each message on a new line in chronological
            order. Start each line with <code>user:</code> for the prospect, <code>agent:</code> for a human
            representative or <code>bot:</code> for a chatbot.</p>
          <p>In <strong>Data</strong>, import a CSV, Excel or JSONL file. Select the conversation column and, if
            present, the human label column. Check the <em>cold</em>, <em>warm</em> and <em>hot</em> mappings.
            Assign any unmapped labels and click <strong>Load / refresh</strong>. Review the anonymization preview
            before scoring.</p>
          <button class="secondary" type="button" data-guide-target="data">Open Data</button>
        </li>
        <li class="panel">
          <h3>Run scoring</h3>
          <p>In <strong>Scoring</strong>, review the two prompts and click <strong>Start scoring</strong>. The first
            method groups probabilities for digits 1 to 9 into three classes. The second uses letters A, B and C.
            The fusion step combines their decisions. Check <strong>Errors</strong> if a row fails.</p>
          <button class="secondary" type="button" data-guide-target="scoring">Open Scoring</button>
        </li>
        <li class="panel">
          <h3>Review and compare results</h3>
          <p>Open <strong>Results</strong> to see the assigned classes and, when human annotations are available,
            evaluation metrics. Download a detailed CSV for each run. In <strong>Model comparison</strong>, upload the
            CSV files from the same dataset and click <strong>Compare runs</strong> to view charts and tables.
            Performance comparisons use the labeled conversations that all runs classified automatically.</p>
          <div class="guide-actions">
            <button class="secondary" type="button" data-guide-target="results">Open Results</button>
            <button class="secondary" type="button" data-guide-target="comparison">Open Model comparison</button>
          </div>
        </li>
      </ol>
      <details class="panel">
        <summary>Reproduce an experiment</summary>
        <p>Keep the dataset, annotations, exact model, both prompts, A/B/C order and fusion weight. Export the results
          as JSON from <strong>Scoring</strong> to retain the probabilities and recorded settings. Use validation data
          to choose a fusion weight and separate test data to report performance.</p>
        <p>To review a run without model calls, import its JSON in <strong>Data</strong> and click
          <strong>View results</strong>. For a file containing predicted classes, select
          <strong>View existing LLM predictions</strong> and choose the prediction column.</p>
      </details>
    </section>
  `, `
    <section class="tab guide" data-tab="guide" lang="fr" aria-labelledby="guide-title">
      <h2 id="guide-title">Guide d’utilisation</h2>
      <p>ConversaScore suit l’évolution de la motivation d’un prospect au fil de la conversation et évalue sa
        disposition à agir à la fin de l’échange. Les deux méthodes tiennent compte du domaine concerné.</p>
      <p>Vous pouvez analyser toute conversation sous forme de texte, y compris les échanges avec un chatbot,
        les transcriptions d’appels téléphoniques, les fils d’e-mails et les SMS. Transcrivez les enregistrements
        audio avant l’importation.</p>
      <button class="secondary" type="button" id="guide-example">Télécharger un exemple annoté (JSONL)</button>
      <p class="guide-note">Ce fichier fictif sert à découvrir l’outil. Dans <strong>Données</strong>, choisissez
        <code>conversation</code> pour le texte et <code>label</code> pour la référence humaine.</p>
      <ol class="guide-steps">
        <li class="panel">
          <h3>Configurer un modèle</h3>
          <p>Choisissez le fournisseur, l’URL de base et le modèle dans <strong>Paramètres</strong>.
            Cliquez sur <strong>Tester le modèle et vérifier les logprobs</strong> pour vérifier les probabilités,
            puis sur <strong>Enregistrer et utiliser</strong>.</p>
          <button class="secondary" type="button" data-guide-target="settings">Ouvrir les paramètres</button>
        </li>
        <li class="panel">
          <h3>Importer les conversations et les annotations</h3>
          <p>Consacrez une ligne du fichier à chaque conversation. Dans la cellule correspondante, séparez les
            messages par un retour à la ligne et gardez l’ordre chronologique. Commencez chaque message par
            <code>user:</code> pour le prospect, <code>agent:</code> pour un conseiller ou <code>bot:</code>
            pour un chatbot.</p>
          <p>Dans <strong>Données</strong>, ajoutez un fichier CSV, Excel ou JSONL. Sélectionnez la colonne des conversations
            et, si elle existe, la colonne d’annotations humaines. Vérifiez les correspondances <em>cold</em>,
            <em>warm</em> et <em>hot</em>, attribuez une classe aux valeurs inconnues et cliquez sur
            <strong>Charger ou actualiser</strong>. Vérifiez l’aperçu d’anonymisation avant l’évaluation.</p>
          <button class="secondary" type="button" data-guide-target="data">Ouvrir les données</button>
        </li>
        <li class="panel">
          <h3>Lancer l’évaluation</h3>
          <p>Dans <strong>Évaluation</strong>, consultez les deux prompts et cliquez sur <strong>Lancer l’évaluation</strong>.
            La première méthode regroupe les probabilités des chiffres 1 à 9 en trois classes. La seconde utilise les
            lettres A, B et C. La fusion combine leurs décisions. Consultez <strong>Erreurs</strong> en cas d’échec.</p>
          <button class="secondary" type="button" data-guide-target="scoring">Ouvrir l’évaluation</button>
        </li>
        <li class="panel">
          <h3>Analyser et comparer les résultats</h3>
          <p>Dans <strong>Résultats</strong>, consultez les classes et, avec des annotations humaines, les métriques
            d’évaluation. Exportez un CSV détaillé par exécution. Dans <strong>Comparaison des modèles</strong>, chargez les
            CSV du même jeu de données et cliquez sur <strong>Comparer les exécutions</strong>.
            Les métriques de performance comparées utilisent les conversations annotées et classées automatiquement dans tous les runs.</p>
          <div class="guide-actions">
            <button class="secondary" type="button" data-guide-target="results">Ouvrir les résultats</button>
            <button class="secondary" type="button" data-guide-target="comparison">Ouvrir la comparaison des modèles</button>
          </div>
        </li>
      </ol>
      <details class="panel">
        <summary>Reproduire une expérience</summary>
        <p>Conservez le jeu de données, les annotations, le modèle exact, les deux prompts, l’ordre A/B/C et le poids de
          fusion utilisés. Exportez aussi les résultats JSON depuis <strong>Évaluation</strong> pour conserver les
          probabilités et les paramètres enregistrés. Utilisez des données de validation distinctes des données de
          test pour choisir le poids de fusion.</p>
        <p>Pour relire une exécution sans appeler de modèle, importez son JSON dans <strong>Données</strong> et cliquez
          sur <strong>Afficher les résultats</strong>. Si vous avez un fichier contenant uniquement des classes prédites,
          sélectionnez <strong>Afficher les prédictions existantes</strong> et indiquez la colonne de prédictions.</p>
      </details>
    </section>
  `);
  host.querySelector('.guide')!.classList.toggle('active', !!active);
  host.querySelector<HTMLButtonElement>('#guide-example')!.onclick = () =>
    downloadBlob('motivation.jsonl', sample, 'application/jsonl;charset=utf-8');
  for (const button of host.querySelectorAll<HTMLButtonElement>('[data-guide-target]')) {
    button.onclick = () => {
      const tab = button.dataset.guideTarget as TabId;
      openTab(tab);
      document.querySelector<HTMLButtonElement>(`nav.tabs button[data-tab="${tab}"]`)?.focus();
    };
  }
}
