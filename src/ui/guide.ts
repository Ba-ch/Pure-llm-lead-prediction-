import sample from '../../docs/examples/motivation.jsonl?raw';
import { downloadBlob } from '../csv';
import type { TabId } from './tabs';

export function renderGuide(host: HTMLElement, openTab: (tab: TabId) => void): void {
  host.innerHTML = `
    <section class="tab guide" data-tab="guide" lang="fr" aria-labelledby="guide-title">
      <h2 id="guide-title">Guide d’utilisation</h2>
      <p>Évaluez la motivation d’un prospect à agir en fin de conversation. Pour chaque échange, les modèles suivent
        l’évolution de sa motivation et interprètent ses décisions selon le domaine.</p>
      <button class="secondary" type="button" id="guide-example">Télécharger un exemple annoté (JSONL)</button>
      <p class="guide-note">Ce fichier fictif sert à découvrir l’outil. Dans <strong>Data</strong>, choisissez
        <code>conversation</code> pour le texte et <code>label</code> pour la référence humaine.</p>
      <ol class="guide-steps">
        <li class="panel">
          <h3>Configurer un modèle</h3>
          <p>Choisissez le fournisseur, l’URL de base et le modèle dans <strong>Settings</strong>.
            Lancez <strong>Test Model &amp; Verify Logprobs</strong> pour vérifier que le modèle renvoie les probabilités
            requises, puis cliquez sur <strong>Save and use</strong>.</p>
          <button class="secondary" type="button" data-guide-target="settings">Ouvrir Settings</button>
        </li>
        <li class="panel">
          <h3>Importer les conversations et les annotations</h3>
          <p>Dans <strong>Data</strong>, ajoutez un fichier CSV, Excel ou JSONL. Sélectionnez la colonne des conversations
            et, si elle existe, la colonne d’annotations humaines. Vérifiez les correspondances <em>cold</em>,
            <em>warm</em> et <em>hot</em>, attribuez une classe aux valeurs inconnues et cliquez sur
            <strong>Load / refresh</strong>. Vérifiez l’aperçu d’anonymisation avant le scoring.</p>
          <button class="secondary" type="button" data-guide-target="data">Ouvrir Data</button>
        </li>
        <li class="panel">
          <h3>Lancer le scoring</h3>
          <p>Dans <strong>Scoring</strong>, consultez les deux prompts et cliquez sur <strong>Start scoring</strong>.
            La première méthode regroupe les probabilités des chiffres 1 à 9 en trois classes. La seconde utilise les
            lettres A, B et C. La fusion combine leurs décisions. Consultez <strong>Errors</strong> en cas d’échec.</p>
          <button class="secondary" type="button" data-guide-target="scoring">Ouvrir Scoring</button>
        </li>
        <li class="panel">
          <h3>Analyser et comparer les résultats</h3>
          <p>Dans <strong>Results</strong>, consultez les classes et, avec des annotations humaines, les métriques
            d’évaluation. Exportez un CSV détaillé par exécution. Dans <strong>Model comparison</strong>, chargez les
            CSV du même jeu de données et cliquez sur <strong>Compare runs</strong> pour afficher tableaux et graphiques.
            Les métriques de performance comparées utilisent les conversations annotées et classées automatiquement dans tous les runs.</p>
          <div class="guide-actions">
            <button class="secondary" type="button" data-guide-target="results">Ouvrir Results</button>
            <button class="secondary" type="button" data-guide-target="comparison">Ouvrir Model comparison</button>
          </div>
        </li>
      </ol>
      <details class="panel">
        <summary>Reproduire une expérience</summary>
        <p>Conservez le jeu de données, les annotations, le modèle exact, les deux prompts, l’ordre A/B/C et le poids de
          fusion utilisés. Exportez aussi les résultats JSON depuis <strong>Scoring</strong> pour conserver les
          probabilités et les paramètres enregistrés. Utilisez des données de validation distinctes des données de
          test pour choisir le poids de fusion.</p>
        <p>Pour relire une exécution sans appeler de modèle, importez son JSON dans <strong>Data</strong> et cliquez
          sur <strong>View results</strong>. Si vous avez un fichier contenant uniquement des classes prédites,
          sélectionnez <strong>View existing LLM predictions</strong> et indiquez la colonne de prédictions.</p>
      </details>
    </section>
  `;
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
