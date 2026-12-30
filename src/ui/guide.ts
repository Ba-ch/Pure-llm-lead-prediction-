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
          <p>Use one row per conversation and one line per message, oldest first. Keep speaker labels such as
            <code>Customer:</code>, <code>Sales:</code> and <code>Bot:</code>. In the preview, <code>user</code>
            identifies the customer and <code>bot</code> groups sales staff and chatbots.</p>
          <p>For numbered speakers or unlabeled text, the default prompts infer roles from context during scoring.
            Check the preview and add explicit roles if the exchange is ambiguous. Rows with only sales or
            chatbot messages are skipped.</p>
          <p>In <strong>Data</strong>, import a CSV, Excel or JSONL file. Select the conversation column and, if
            present, the human label column. Check the <em>cold</em>, <em>warm</em> and <em>hot</em> mappings.
            Assign any unmapped labels and click <strong>Load / refresh</strong>. Review the anonymization preview
            before scoring.</p>
          <button class="secondary" type="button" data-guide-target="data">Open Data</button>
        </li>
        <li class="panel">
          <h3>Run scoring and save the results</h3>
          <p>In <strong>Scoring</strong>, review the two prompts and click <strong>Start scoring</strong>. The first
            method groups probabilities for digits 1 to 9 into three classes. The second uses letters A, B and C.
            The fusion step combines their decisions. Check <strong>Errors</strong> if a row fails.</p>
          <p>When scoring finishes, click <strong>Export JSON</strong> in <strong>Scoring</strong> before closing
            the app. Keep <code>results.json</code> to reopen the run later. It includes the conversation text
            as scored, the model probabilities and the recorded settings.</p>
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
      <section class="panel">
        <h3>Reopen a saved run without calling the model</h3>
        <p>In <strong>Scoring</strong>, click <strong>Import JSON</strong>, choose your saved
          <code>results.json</code> and open <strong>Results</strong>. You can also select the file in
          <strong>Data</strong> and click <strong>View results</strong>.</p>
        <p>Both paths rebuild the report in your browser from the saved probabilities. You can skip model setup,
          data preparation and <strong>Start scoring</strong>.</p>
      </section>
      <details class="panel">
        <summary>Reproduce an experiment</summary>
        <p>Keep the dataset, annotations, exact model, both prompts, A/B/C order and fusion weight. Use validation data
          to choose a fusion weight and separate test data to report performance.</p>
        <p>For a file containing predicted classes, open <strong>Data</strong>, select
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
          <p>Consacrez une ligne du fichier à chaque conversation. Dans la cellule, séparez les messages par un
            retour à la ligne et gardez l’ordre chronologique. Conservez les rôles comme <code>Client :</code>,
            <code>Commercial :</code> et <code>Bot :</code>. Dans l’aperçu, <code>user</code> désigne le client
            et <code>bot</code> regroupe les commerciaux, les conseillers et les chatbots.</p>
          <p>Si les intervenants sont numérotés ou les messages sans étiquette, les prompts par défaut déduisent
            les rôles du contexte pendant l’évaluation. Vérifiez l’aperçu et précisez les rôles en cas de doute.
            Les échanges contenant uniquement des messages du conseiller ou du chatbot sont exclus de l’évaluation.</p>
          <p>Dans <strong>Données</strong>, ajoutez un fichier CSV, Excel ou JSONL. Sélectionnez la colonne des conversations
            et, si elle existe, la colonne d’annotations humaines. Vérifiez les correspondances <em>cold</em>,
            <em>warm</em> et <em>hot</em>, attribuez une classe aux valeurs inconnues et cliquez sur
            <strong>Charger ou actualiser</strong>. Vérifiez l’aperçu d’anonymisation avant l’évaluation.</p>
          <button class="secondary" type="button" data-guide-target="data">Ouvrir les données</button>
        </li>
        <li class="panel">
          <h3>Lancer l’évaluation et enregistrer les résultats</h3>
          <p>Dans <strong>Évaluation</strong>, consultez les deux prompts et cliquez sur <strong>Lancer l’évaluation</strong>.
            La première méthode regroupe les probabilités des chiffres 1 à 9 en trois classes. La seconde utilise les
            lettres A, B et C. La fusion combine leurs décisions. Consultez <strong>Erreurs</strong> en cas d’échec.</p>
          <p>À la fin du traitement, cliquez sur <strong>Exporter le JSON</strong> dans <strong>Évaluation</strong>
            avant de fermer l’application. Conservez <code>results.json</code> pour retrouver le texte des
            conversations tel qu’il a été évalué, les probabilités du modèle et les paramètres enregistrés.</p>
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
      <section class="panel">
        <h3>Retrouver les résultats sans rappeler le modèle</h3>
        <p>Dans <strong>Évaluation</strong>, cliquez sur <strong>Importer un JSON</strong>, choisissez le fichier
          <code>results.json</code> enregistré, puis ouvrez <strong>Résultats</strong>. Vous pouvez aussi sélectionner
          ce fichier dans <strong>Données</strong> et cliquer sur <strong>Afficher les résultats</strong>.</p>
        <p>Dans les deux cas, le navigateur reconstitue le rapport à partir des probabilités enregistrées.
          Vous pouvez consulter les résultats sans reconfigurer le modèle, préparer à nouveau les données
          ni relancer l’évaluation.</p>
      </section>
      <details class="panel">
        <summary>Reproduire une expérience</summary>
        <p>Conservez le jeu de données, les annotations, le modèle exact, les deux prompts, l’ordre A/B/C et le poids de
          fusion utilisés. Utilisez des données de validation distinctes des données de
          test pour choisir le poids de fusion.</p>
        <p>Si vous avez un fichier contenant uniquement des classes prédites, ouvrez <strong>Données</strong>,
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
