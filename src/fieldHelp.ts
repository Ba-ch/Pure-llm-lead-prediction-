import { DIGITS, DIGIT_CLASS_RANGE } from './scoring';

export interface FieldHelp {
  label: string;
  description: string;
  range?: string;
  example?: string;
}

function field(label: string, description: string, range = '', example = ''): FieldHelp {
  return { label, description, range, example };
}

const classes = 'cold, warm, hot';
const probability = '0–1';
const digitClass = field('Method 1 class', 'The class with the largest total probability wins. Exact ties follow cold, warm, hot order.', classes, 'warm');
const letterClass = field('Method 2 class', 'The most probable letter determines the class using the selected order. By default A means cold, B means warm and C means hot.', classes, 'hot');
const digitMass = field('Class range probability mass (Method 1)', 'Total renormalized probability of the digits in the predicted class, using 1–3 for cold, 4–6 for warm and 7–9 for hot. The Method 1 score is this total expressed as a percentage.', probability, '0.82');
const letterMass = field('Class range probability mass (Method 2)', 'Renormalized probability of the predicted letter. A high value means the model clearly favors one class.', probability, '0.74');

export const FIELD_HELP: Record<string, FieldHelp> = {
  connection: field('Saved connection', 'Select a saved model and endpoint to use for scoring.'),
  dataset: field('Dataset', 'The input file for this run. Only one dataset is evaluated at a time.'),
  provider: field('Provider', 'The service that receives the conversation and returns token probabilities.', 'openai, vertex_gemini, ollama'),
  baseUrl: field('Base URL', 'The web address of the service that runs your model.', 'HTTP or HTTPS', 'http://localhost:11434'),
  model: field('Model name', 'The exact model name or tag recognized by the provider.', '', 'gemma3:4b'),
  pulledModels: field('Locally pulled models', 'Choose a model already installed on your Ollama server.'),
  apiKey: field('API credential', 'The key or temporary access token used to sign in to your provider.'),
  remember: field('Remember credential', 'Keep the key on this device after you close the tab. Leave this off on shared computers.'),
  gcpProjectId: field('Google Cloud project ID', 'The project that has permission to use the Vertex AI model.'),
  gcpLocation: field('Google Cloud location', 'The region where the model runs, or global when available.', '', 'global'),
  maxTokensParam: field('Token limit parameter', 'Choose the name your provider uses for its output limit.', 'max_tokens, max_completion_tokens'),
  concurrency: field('Parallel calls', 'How many conversations can be processed at once. Lower this if your provider rejects frequent requests.', '1–20', '3'),
  timeoutMs: field('Timeout per call', 'How long to wait for each model response before recording an error.', 'At least 1000 milliseconds', '30000'),
  top_logprobs: field('Candidate tokens', 'Number of alternatives requested for the first token. Method 1 requests 20, while the setting controls Method 2 and verification.', '10–20, default 20', '20'),
  logprobs: field('Token probabilities', 'The model must return the likelihood of each candidate for scoring.', 'Always enabled'),
  temperature: field('Temperature', 'Controls randomness in the model’s response. Fixed at zero to make repeated results more consistent.', '0', '0'),
  max_tokens: field('Maximum generated tokens', 'Only the first generated token is used for scoring. The output limit is fixed at one.', '1', '1'),
  token: field('Candidate token', 'One possible piece of text the model could generate first.', '', '5'),
  logprob: field('Log probability', 'A way to express how likely a candidate is. Values closer to zero mean higher likelihood.', 'At most 0', '-0.31'),
  generated_token: field('Generated token', 'The first piece of text selected by the model.', '', 'B'),
  file: field('Data file', 'Choose a table of conversations or predictions, or a saved scoring export.', 'CSV, XLSX, XLS, JSONL, scoring JSON'),
  dataMode: field('Import mode', 'Prepare conversations for scoring or view existing predictions without a model request.'),
  colPrediction: field('LLM prediction column', 'Choose the column containing the class assigned by the model.'),
  colId: field('Row ID column', 'Choose an identifier or leave this empty to use row numbers.'),
  savedPrediction: field('LLM prediction', 'Class imported from the selected prediction column. A dash indicates a missing decision.', 'cold, warm, hot, review'),
  importedText: field('Conversation', 'Text from the selected conversation column, displayed locally.'),
  predictionMatch: field('Match', 'Whether the imported prediction matches the human label. A dash indicates that one or both are unavailable.'),
  comparisonFiles: field('Run CSVs', 'Select the conversation results CSV from each scoring run on the same dataset. Detailed files allow full conversation checks.'),
  runName: field('Run', 'A short name for this file in the comparison. The run number follows upload order.'),
  fileName: field('Source file', 'The name of the uploaded results CSV.'),
  firstRun: field('First run', 'The first run in a pair. A positive difference favors this run.'),
  secondRun: field('Second run', 'The second run in a pair. A negative difference favors this run.'),
  matchedCoverage: field('Matched coverage', 'Share of matched conversations classified automatically by this run. Reviews and failures remain in the denominator.', probability),
  modelAgreement: field('Model agreement', 'Share of automatic decisions where both runs chose the same class. Human labels are optional for this measure.', probability),
  modelKappa: field('Model kappa', 'Agreement between runs adjusted for chance. A cold versus hot disagreement counts more than a disagreement between neighbors.', '−1 to 1'),
  difference: field('Difference', 'The first run’s estimate minus the second run’s estimate on the same conversations.'),
  uniqueIds: field('Unique IDs', 'Number of distinct conversation IDs across all files.'),
  unmatched: field('Missing IDs', 'IDs absent from one or more runs.'),
  textConflict: field('Text conflicts', 'Shared IDs excluded because conversation text or excerpts differ across files.'),
  labelConflict: field('Label conflicts', 'Remaining shared IDs excluded because human labels differ across files.'),
  matched: field('Matched', 'IDs present in all runs with no conflicting conversation text or labels.'),
  partialText: field('Limited text checks', 'Matched IDs without full conversation text in every file. These may rely on excerpts or IDs alone.'),
  unlabeled: field('Missing labels', 'Matched IDs lacking a human label in at least one file.'),
  notClassified: field('No shared decision', 'Matched and labeled IDs with at least one review, invalid result or error.'),
  colText: field('Conversation column', 'Select the full exchange between the customer and the sales team or chatbot. Keep speaker labels and message order intact.'),
  colLabel: field('Label column', 'Choose the human label used to evaluate predictions, or leave it empty.'),
  limitN: field('Row limit', 'Load only the first part of the file. Leave this empty to load all rows.', 'Positive integer or blank', '100'),
  emails: field('Emails', 'Replace email addresses with a placeholder before sending conversations to the provider.'),
  phones: field('Phone numbers', 'Replace phone numbers with a placeholder before sending conversations to the provider.'),
  customPatterns: field('Custom patterns', 'Use text matching rules called regular expressions to mask other sensitive details. Enter one per line.'),
  synCold: field('Cold labels', 'Comma-separated values that identify cold conversations.', '', 'cold, cold lead'),
  synWarm: field('Warm labels', 'Comma-separated values that identify warm conversations.', '', 'warm, warm lead'),
  synHot: field('Hot labels', 'Comma-separated values that identify hot conversations.', '', 'hot, hot lead'),
  order: field('A/B/C order', 'With abc, A means cold, B means warm and C means hot. With cba, A and C swap meanings to test whether order influences the model.', 'abc, cba', 'abc'),
  rowsToScore: field('Rows to score', 'Score the first rows in file order, leaving the rest loaded. Leave blank for all loaded rows.', 'Whole number from 1 to the number of loaded rows, or blank', '50'),
  N: field('Position bias sample size (N)', 'Number of randomly selected conversations used to test whether option order affects the model. A larger sample gives a more reliable check and may require more calls.', '0 disables the check, up to the number of rows selected for scoring', '50'),
  customSystem: field('Method 1 prompt', 'Edit the signals and scoring rules sent to the model for its digit rating. Restore the original to undo your edits.'),
  customAbc: field('Method 2 prompt', 'Edit how the model interprets the three classes. For the bias check, the app reverses your class descriptions automatically.'),
  fusionValidated: field('Validation status', 'True when the settings were selected on validation data. False means the settings are provisional.', 'true or false'),
  fusionParams: field('Cascade parameters', 'The original settings used to combine both methods when scoring this run.'),
  fusionWeightOverride: field('Adjusted Method 1 weight', 'The weight applied on the Results page for this run. Reset to use the original scoring weight.', probability, '0.6'),
  abcWeight: field('Method 2 weight', 'The share of the vote given to the letter probabilities when the two classes are neighbors. The two weights always add up to one.', probability, '0.4'),
  w: field('Method 1 weight (w)', 'The share of the combined vote given to Method 1. The rest comes from Method 2.', probability, '0.5'),
  step: field('Decision step', 'Shows whether the methods agreed, contradicted each other, or combined their probabilities by soft voting. Missing means a prediction was unavailable.', 'agreement, contradiction, softVote, missing'),
  fusedMass: field('Soft vote probability', 'The largest combined class probability. Only a soft vote produces this value.', probability, '0.65'),
  variant: field('Comparison', 'Compares the fixed cascade with each method alone and soft voting without manual review.'),
  coverage: field('Global coverage', 'Share of all submitted conversations classified automatically. The total includes reviews, invalid conversations and errors.', probability),
  validCoverage: field('Valid-case coverage', 'Share of successful conversations classified automatically. Reviews remain in the denominator.', probability),
  submitted: field('Submitted', 'All conversations selected for scoring, including invalid rows and errors.'),
  scoringVersion: field('Scoring version', 'Version of the digit scale and aggregation used for this run.'),
  digitPromptHash: field('Method 1 prompt fingerprint', 'Identifies the exact instructions sent to Method 1 without storing their content.'),
  abcPromptHash: field('Method 2 prompt fingerprint', 'Identifies the exact instructions and option order sent to Method 2.'),
  digitModelVersion: field('Method 1 model identifier', 'Model name or version reported by the provider for Method 1, when available.'),
  abcModelVersion: field('Method 2 model identifier', 'Model name or version reported by the provider for Method 2, when available.'),
  biasSeed: field('Position bias seed', 'Starting number used to repeat the sample on the same ordered conversations.'),
  weightedKappa: field('Weighted kappa', 'Measures agreement with the human label after allowing for chance. Opposite classes count more heavily than neighboring classes.', '−1 to 1'),
  classified: field('Classified', 'Number of successfully processed conversations assigned a class without review.'),
  labeled: field('Labeled decisions', 'Classified conversations with a human label available for measuring accuracy, macro-F1 and weighted kappa.'),
  methodAgreement: field('Method agreement rate', 'Share of paired predictions where both methods select the same class before fusion.', probability),
  gapDistribution: field('Class gap counts', 'Counts matching, neighboring and opposite predictions from the two methods, including pairs sent to review.'),
  stepDistribution: field('Decision step counts', 'Counts how often each step decided the result. Standalone methods do not use the cascade.'),
  includeOriginal: field('Include original conversation', 'Include the full text before masking when available. It may contain personal details.'),
  importResults: field('Import JSON', 'Load a previously exported set of results without calling the model.'),
  resultSearch: field('Search results', 'Find a row by ID or by words in the conversation as scored. The search ignores capitalization.'),
  minScore: field('Minimum Method 1 score', 'Keep conversations with a Method 1 score at or above this value.', '0–100 or blank'),
  maxScore: field('Maximum Method 1 score', 'Keep conversations with a Method 1 score at or below this value.', '0–100 or blank'),
  pageSize: field('Rows per page', 'Choose how many matching conversations to show on each page. CSV downloads include all matching pages.', '10, 25, 50, 100', '25'),
  results: field('Results', 'One record for each processed conversation, including invalid conversations and errors.'),
  dataDictionary: field('Data dictionary', 'A guide to the fields in the app and exported results.'),
  run: field('Scoring settings', 'The settings used when this conversation was scored.'),
  id: field('Row ID', 'Identifies the conversation in the loaded data.', '', '12'),
  excerpt: field('Conversation excerpt', 'A short preview of the conversation. Open the row to read the full text.'),
  textAnonymised: field('Conversation as scored', 'The full conversation used for scoring after any selected masking.'),
  textOriginal: field('Original conversation', 'The full text from the source file before masking.'),
  label: field('Human label', 'The first reviewer’s class for this conversation.', classes),
  label2: field('Second human label', 'The second reviewer’s class for this conversation.', classes),
  abcTopLogprobs: field('Method 2 candidates', 'Number of candidate letters or other tokens requested from the provider for Method 2.', '10–20', '20'),
  status: field('Status', 'Invalid output means Method 1 found no usable digit from 1 to 9 after three attempts and sent the row to manual review. Invalid indicates unusable input or predictions, and error indicates a failed request or processing step.', 'ok, invalid, invalid_output, error'),
  error: field('Processing message', 'Why the conversation was flagged invalid or could not be processed.'),
  digit: field('Method 1', 'Uses the probabilities of digits from one to nine to calculate a Method 1 score.'),
  abc: field('Method 2', 'Chooses the class corresponding to the most probable letter.'),
  probs: field('Digit probabilities', 'Renormalized probabilities for digits 1 to 9 add up to one. Equivalent forms such as ٣, ３ and 3 share a single entry using their highest probability.', probability),
  score: field('Method 1 score', 'The highest of the three class probabilities, expressed as a percentage. A high score can belong to any class.', '0–100', '67'),
  topDigit: field('Most probable digit', 'The single digit with the highest renormalized probability. Its class can differ from the range with the largest total.', '1–9', '7'),
  classPredicted: field('Predicted class', 'Method 1 selects the digit range with the largest total probability. Method 2 uses the most probable letter.', classes),
  'digit.classPredicted': digitClass,
  'abc.classPredicted': letterClass,
  classRangeMass: field('Class range probability mass', 'Method 1 adds the renormalized probabilities in the predicted class’s digit range. Method 2 uses the renormalized probability of the predicted letter.', probability),
  'digit.classRangeMass': digitMass,
  'abc.classRangeMass': letterMass,
  classProbs: field('Class probabilities (Method 1)', 'Add the probabilities for digits 1–3 for cold, 4–6 for warm and 7–9 for hot. The three totals add up to one and are used for soft voting.', probability),
  fusion: field('Fusion', 'Matching predictions keep their class and opposite predictions go to review. Neighboring predictions always use a weighted vote.'),
  agree: field('Methods agree', 'True when both methods predict the same class.', 'true or false'),
  agreement: field('Methods agree', 'Whether both methods predict the same class. Check the decision step for missing predictions.', 'yes, no, blank'),
  gap: field('Class gap', 'The distance between the two predictions. A missing prediction leaves this value blank.', '0 same, 1 adjacent, 2 opposite', '1'),
  finalClass: field('Final class', 'The class after combining both methods, or review when someone needs to check the conversation.', 'cold, warm, hot, review'),
  positionBias: field('Position bias check', 'Compares Method 2 on the same conversations using both option orders. The second prediction is mapped back to the original classes.'),
  biasClass: field('Opposite order class', 'The class predicted when A and C swap meanings for a sampled conversation.', classes),
  biasStatus: field('Position bias status', 'Shows whether the sampled conversation produced a usable comparison. A blank means it was outside the sample.', 'ok, invalid, error, blank'),
  biasError: field('Position bias message', 'Why this sampled conversation could not be compared across the two orders.'),
  sampleCount: field('Sampled conversations', 'The number of selected conversations processed during the run.'),
  pairCount: field('Valid pairs', 'The number of conversations with usable predictions in both orders. Only these pairs enter the comparison.'),
  agreementRate: field('Agreement rate', 'The fraction of paired predictions that match after reversing the options. A value close to one indicates little change with order.', probability, '0.9'),
  kappaQuadratic: field('Quadratic weighted Cohen’s kappa', 'Measures agreement across orders after allowing for chance, with larger penalties for opposite classes. Near one indicates strong consistency, and a blank means the measure is undefined.', '−1 to 1', '0.8'),
  raterKappa: field('Quadratic weighted Cohen’s kappa', 'Agreement between reviewers after allowing for chance. Opposite classes count more heavily than neighboring classes.', '−1 to 1'),
  raterAgreement: field('Reviewer agreement rate', 'The fraction of conversations on which both reviewers gave the same label.', probability),
  auc: field('AUC', 'How often a hot conversation ranks above a conversation with another label. A value near one indicates better ranking.', probability),
  brier: field('Brier score', 'Measures the size of errors in the estimated likelihood of a hot conversation. Smaller values are better.', probability),
  ece: field('Expected calibration error', 'How closely estimated likelihoods match observed rates across groups of similar predictions. Smaller values are better.', probability),
  accuracy: field('Accuracy', 'The share of predictions matching the human labels.', probability),
  macroF1: field('Macro-F1', 'Measures how well each class is found while limiting false matches. All three classes receive equal weight.', probability),
  diffAuc: field('AUC difference', 'How much better Method 1 ranks hot conversations compared with Method 2. A negative value favors Method 2.', '−1 to 1'),
  diffF1: field('Macro-F1 difference', 'The difference in balanced class performance between the methods. A positive value favors Method 1.', '−1 to 1'),
  interval: field('95% bootstrap interval', 'Shows how much a metric may vary when similar samples are drawn from these rows.'),
  reviewRate: field('Manual review rate', 'The share of conversations the cascade sends for a manual check.', probability),
  confusionMatrix: field('Confusion matrix', 'Each cell counts conversations with the row’s human label and the column’s prediction. The percentage uses all labeled conversations.'),
  reliability: field('Reliability curves', 'Compare the estimated likelihood of hot with how often the human label was hot. The diagonal shows a perfect match.'),
  meanProbability: field('Mean probability', 'The average estimated likelihood of hot for a group of similar predictions.', probability),
  histogram: field('Method 1 score distribution', 'Counts conversations in each ten-point interval of the Method 1 score.'),
  classCounts: field('Class distribution', 'Counts conversations assigned to each class.'),
  system: field('System', 'The source of a prediction or label. The majority baseline always predicts the most frequent human class in the comparison.'),
  n: field('n', 'Number of conversations used for this result. Each comparison uses the same labeled decisions for both systems.'),
  runNumber: field('Run', 'Run number in this dataset’s session history.'),
  tableN: field('Table n', 'Number of cases covered by this table.'),
  bootstrapMean: field('Mean difference', 'Average of the differences between Method 1 and Method 2 across the defined paired bootstrap draws.'),
  omitted: field('Omitted draws', 'Bootstrap draws left out because the measure was undefined.'),
  minimum: field('Minimum', 'Lowest value observed across the settings tested.'),
  maximum: field('Maximum', 'Highest value observed across the settings tested.'),
  spread: field('Range', 'Difference between the largest and smallest values.'),
  reference: field('Fixed setting', 'Value at the reference vote weight.'),
  location: field('Position', 'Whether the reference value is inside the observed range or at either edge.'),
  metric: field('Measure', 'The measure being estimated or compared. All kappa values use quadratic weights.'),
  point: field('Estimate', 'The observed value on the original sample. For paired differences a positive value favors the first system.'),
  lo: field('CI lower', 'The lower end of the bootstrap interval.'),
  hi: field('CI upper', 'The upper end of the bootstrap interval.'),
  excludesZero: field('CI excludes 0', 'True when the entire interval for the paired difference lies above or below zero.'),
  coldValue: field('Cold', 'Count or row share assigned to cold.'),
  warmValue: field('Warm', 'Count or row share assigned to warm.'),
  hotValue: field('Hot', 'Count or row share assigned to hot.'),
  precision: field('Precision', 'Among predictions of this class, the share confirmed by a human.', probability),
  recall: field('Recall', 'Among conversations labeled with this class, the share correctly identified.', probability),
  f1: field('F1', 'Balances precision and recall. A class with no human examples or no predictions receives zero.', probability),
  support: field('Support', 'Number of conversations assigned this class by the human reviewer.'),
  distance: field('Error distance', 'Exact matches have no error, adjacent classes are one step apart and distant classes are two steps apart.'),
  share: field('Share', 'Fraction of labeled decisions in this category.', probability),
  correct: field('Correct', 'Number of predictions matching the human label.'),
  category: field('Change', 'A correction fixes an error and a degradation introduces one. A changed prediction can also remain wrong.'),
  ids: field('Conversation IDs', 'Identifiers in the same order as the scored rows.'),
  changed: field('Changed', 'Final decisions that differ from the applied weights, including unlabeled conversations.'),
  missingVotes: field('Unavailable votes', 'Number of decisions that cannot be replayed or compared without the original class probabilities.'),
  scope: field('Group', 'All labeled conversations or just those where the two methods disagree by one class.'),
  excluded: field('Excluded', 'Rows without successful results for both methods.'),
  labeledCount: field('Labeled', 'Successful conversations with a human label, including those sent to review.'),
  compared: field('Compared', 'Labeled conversations with a final class, used for paired comparisons.'),
  reviews: field('Reviews', 'Successful conversations sent to manual review.'),
  majority: field('Majority', 'Most common human label on the shared comparison rows.'),
  seed: field('Seed', 'Starting number used to repeat the same random draws.'),
  resamples: field('Resamples', 'Number of repeated samples drawn with replacement to calculate the intervals.'),
  intervalLevel: field('Interval level', 'Share of the bootstrap distribution covered by the interval.'),
  count: field('Count', 'How many conversations are in the group.'),
  prediction: field('Prediction', 'The class assigned by the method selected above.', classes),
  name: field('Field name', 'The identifier used in the app or export.'),
  description: field('Description', 'An explanation of how to read a field.'),
  range: field('Allowed values', 'Possible values and defaults where relevant.'),
  example: field('Example', 'One possible value for this field.')
};

for (const [name, bounds] of Object.entries(DIGIT_CLASS_RANGE)) {
  const digits = bounds.join('–');
  const suffix = name[0].toUpperCase() + name.slice(1);
  FIELD_HELP[name] = field(`${suffix} (Method 1)`, `Sum of the renormalized probabilities of digits ${digits} in the ${name} range.`, probability);
  FIELD_HELP[`p${suffix}`] = field(`${suffix} (Method 2)`, `Renormalized probability of ${name} from the letters A, B and C. The three class probabilities add up to one.`, probability);
  FIELD_HELP[`p_${name}`] = FIELD_HELP[`p${suffix}`];
  FIELD_HELP[`class_prob_${name}`] = FIELD_HELP[name];
}
for (const key of ['w', 'n', 'seed', 'resamples', 'submitted', 'excluded', 'labeledCount', 'compared', 'reviews', 'majority', 'intervalLevel']) {
  FIELD_HELP['report_' + key] = FIELD_HELP[key];
}
for (const digit of DIGITS) {
  FIELD_HELP[`p_digit_${digit}`] = field(`Digit ${digit}`, `Renormalized probability of digit ${digit} among digits 1–9.`, probability);
}

const aliases: Record<string, string> = {
  topLogprobs: 'top_logprobs', abcOrder: 'order', abc_order: 'order',
  label_2: 'label2', final_class: 'finalClass',
  conversation_as_scored: 'textAnonymised', conversation_original: 'textOriginal',
  top_digit: 'topDigit', class_digit: 'digit.classPredicted',
  class_abc: 'abc.classPredicted', class_range_mass_digit: 'digit.classRangeMass',
  class_range_mass_abc: 'abc.classRangeMass'
};
for (const [name, source] of Object.entries(aliases)) FIELD_HELP[name] = FIELD_HELP[source];

export function dataDictionary() {
  return Object.entries(FIELD_HELP).map(([name, { label, description, range, example }]) => ({
    name, label, description, range: range ?? '', example: example ?? ''
  }));
}
