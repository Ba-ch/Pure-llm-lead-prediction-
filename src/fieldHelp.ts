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
const digitClass = field('Threshold classification', 'The intent score determines the class. Scores at either threshold are warm.', classes, 'warm');
const letterClass = field('Method 2 class', 'The most probable letter determines the class using the selected order. By default A means cold, B means warm and C means hot.', classes, 'hot');
const digitMass = field('Class range probability mass (Method 1)', 'Total renormalized probability of the digits in the predicted class, using 0–3 for cold, 4–6 for warm and 7–9 for hot. A high value means the digits support the threshold classification.', probability, '0.82');
const letterMass = field('Class range probability mass (Method 2)', 'Renormalized probability of the predicted letter. A high value means the model clearly favors one class.', probability, '0.74');

export const FIELD_HELP: Record<string, FieldHelp> = {
  connection: field('Saved connection', 'Select a saved model and endpoint to use for scoring.'),
  dataset: field('Dataset', 'The input file for this run. Only one dataset is evaluated at a time.'),
  reportProvider: field('Provider', 'Select one provider within the current dataset.'),
  reportRun: field('Model and run', 'Choose a scoring run. Repeated runs remain separate.'),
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
  top_logprobs: field('Candidate tokens', 'Number of likely alternatives requested for the first generated token, a small piece of text. Requesting 20 makes it more likely that all ten digits appear.', '10–20, default 20', '20'),
  logprobs: field('Token probabilities', 'The model must return the likelihood of each candidate for scoring.', 'Always enabled'),
  temperature: field('Temperature', 'Controls randomness in the model’s response. Fixed at zero to make repeated results more consistent.', '0', '0'),
  max_tokens: field('Maximum generated tokens', 'Only the first generated token is used for scoring. The output limit is fixed at one.', '1', '1'),
  token: field('Candidate token', 'One possible piece of text the model could generate first.', '', '5'),
  logprob: field('Log probability', 'A way to express how likely a candidate is. Values closer to zero mean higher likelihood.', 'At most 0', '-0.31'),
  generated_token: field('Generated token', 'The first piece of text selected by the model.', '', 'B'),
  file: field('Conversation file', 'Choose a file containing one conversation per row.', 'CSV, XLSX, XLS, JSONL'),
  colText: field('Conversation column', 'Choose the column containing the complete user and bot conversation.'),
  colLabel: field('Label column', 'Choose the human label used to evaluate predictions, or leave it empty.'),
  colLabel2: field('Second label column', 'Choose the second reviewer’s labels to compare the two reviewers.'),
  limitN: field('Row limit', 'Load only the first part of the file. Leave this empty to load all rows.', 'Positive integer or blank', '100'),
  emails: field('Emails', 'Replace email addresses with a placeholder before sending conversations to the provider.'),
  phones: field('Phone numbers', 'Replace phone numbers with a placeholder before sending conversations to the provider.'),
  customPatterns: field('Custom patterns', 'Use text matching rules called regular expressions to mask other sensitive details. Enter one per line.'),
  synCold: field('Cold labels', 'Comma-separated names that your reviewers use for cold conversations.', '', 'cold, cold lead'),
  synWarm: field('Warm labels', 'Comma-separated names that your reviewers use for warm conversations.', '', 'warm, warm lead'),
  synHot: field('Hot labels', 'Comma-separated names that your reviewers use for hot conversations.', '', 'hot, hot lead'),
  low: field('Lower threshold', 'Lower threshold on the 0–100 intent score. Below this value the conversation is classified as cold.', '0–100, default 33', '33'),
  high: field('Upper threshold', 'Above this value the conversation is classified as hot. The interval from the lower threshold through the upper threshold is warm.', '0–100, default 66', '66'),
  thresholds: field('Intent score thresholds', 'The two limits used for threshold classification.', '0–100', '33 and 66'),
  order: field('A/B/C order', 'With abc, A means cold, B means warm and C means hot. With cba, A and C swap meanings to test whether order influences the model.', 'abc, cba', 'abc'),
  rowsToScore: field('Rows to score', 'Score the first rows in file order, leaving the rest loaded. Leave blank for all loaded rows.', 'Whole number from 1 to the number of loaded rows, or blank', '50'),
  N: field('Position bias sample size (N)', 'Number of randomly selected conversations used to test whether option order affects the model. A larger sample gives a more reliable check and may require more calls.', '0 disables the check, up to the number of rows selected for scoring', '50'),
  customSystem: field('Custom Method 1 prompt', 'Instructions for the digit rating. Leave empty to use the standard instructions.'),
  fusionValidated: field('Validation status', 'True when the settings were selected on validation data. False means the settings are provisional.', 'true or false'),
  fusionParams: field('Cascade parameters', 'The fixed settings used to combine both methods for this run.'),
  tau: field('Margin cutoff (τ)', 'For neighboring predictions, Method 1 decides when its normalized decision margin reaches this cutoff. Below it the methods vote together.', probability, '0.2'),
  w: field('Method 1 weight (w)', 'The share of the combined vote given to Method 1. The rest comes from Method 2.', probability, '0.5'),
  mu: field('Comparison cutoff (μ)', 'The comparison uses this minimum class range probability mass to accept a Method 1 decision based on margin. The main cascade ignores this cutoff.', '0.3–0.8'),
  step: field('Decision step', 'Shows whether the methods agreed, contradicted each other, used the margin or combined their probabilities. Missing means a prediction was unavailable.', 'agreement, contradiction, margin, softVote, missing'),
  fusedMass: field('Soft vote probability', 'The largest combined class probability. Only a soft vote produces this value.', probability, '0.65'),
  variant: field('Comparison', 'Shows the fixed cascade alongside versions with one decision step changed or one method used alone.'),
  coverage: field('Coverage', 'Share of successfully processed conversations assigned a class. Conversations sent to review stay in the total.', probability),
  weightedKappa: field('Weighted kappa', 'Measures agreement with the human label after allowing for chance. Opposite classes count more heavily than neighboring classes.', '−1 to 1'),
  classified: field('Classified', 'Number of successfully processed conversations assigned a class without review.'),
  labeled: field('Labeled decisions', 'Classified conversations with a human label available for measuring accuracy, macro-F1 and weighted kappa.'),
  methodAgreement: field('Method agreement rate', 'Share of paired predictions where both methods select the same class before fusion.', probability),
  gapDistribution: field('Class gap counts', 'Counts matching, neighboring and opposite predictions from the two methods, including pairs sent to review.'),
  stepDistribution: field('Decision step counts', 'Counts how often each step decided the result. Standalone methods do not use the cascade.'),
  includeOriginal: field('Include original conversation', 'Include the full text before masking when available. It may contain personal details.'),
  importResults: field('Import JSON', 'Load a previously exported set of results without calling the model.'),
  resultSearch: field('Search results', 'Find a row by ID or by words in the conversation as scored. The search ignores capitalization.'),
  minScore: field('Minimum intent score', 'Keep conversations with an intent score at or above this value.', '0–100 or blank'),
  maxScore: field('Maximum intent score', 'Keep conversations with an intent score at or below this value.', '0–100 or blank'),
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
  status: field('Status', 'An invalid conversation has no usable digit, letter or candidate distribution. An error means the request or processing failed.', 'ok, invalid, error'),
  error: field('Processing message', 'Why the conversation was flagged invalid or could not be processed.'),
  digit: field('Method 1', 'Uses the probabilities of digits from zero to nine to calculate an intent score.'),
  abc: field('Method 2', 'Chooses the class corresponding to the most probable letter.'),
  probs: field('Digit probabilities', 'Renormalized probability of each digit from 0 to 9 after excluding other tokens. The ten values add up to one.', probability),
  expectation: field('Expected digit', 'Average digit weighted by its renormalized probability.', '0–9', '4.5'),
  score: field('Intent score', 'The expected digit expressed on a scale from 0 to 100. A higher score indicates stronger interest.', '0–100', '67'),
  topDigit: field('Most probable digit', 'The digit with the highest renormalized probability.', '0–9', '7'),
  classPredicted: field('Predicted class', 'Method 1 uses threshold classification of the intent score. Method 2 uses the most probable letter.', classes),
  'digit.classPredicted': digitClass,
  'abc.classPredicted': letterClass,
  margin: field('Normalized decision margin', 'Measures how far the intent score is from the closest class boundary. Near zero the class can easily change, while near one it is more stable.', probability, '0.029'),
  classRangeMass: field('Class range probability mass', 'Method 1 adds the renormalized probabilities in the predicted class’s digit range. Method 2 uses the renormalized probability of the predicted letter.', probability),
  'digit.classRangeMass': digitMass,
  'abc.classRangeMass': letterMass,
  classProbs: field('Class probabilities (Method 1)', 'Each class receives the sum of the renormalized probabilities of its digits. The three values add up to one.', probability),
  fusion: field('Fusion', 'Matching predictions keep their class and opposite predictions go to review. Neighboring predictions use the normalized decision margin or a weighted vote.'),
  agree: field('Methods agree', 'True when both methods predict the same class.', 'true or false'),
  agreement: field('Methods agree', 'Whether both methods predict the same class. Check the decision step for missing predictions.', 'yes, no, blank'),
  gap: field('Class gap', 'The distance between the two predictions. A gap of two also marks a missing prediction, so check the decision step.', '0 same, 1 adjacent, 2 opposite or missing', '1'),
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
  histogram: field('Intent score distribution', 'Counts conversations in each ten-point interval of the intent score.'),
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
  reference: field('Fixed setting', 'Value at the reference margin cutoff and vote weight.'),
  location: field('Position', 'Whether the reference value is inside the observed range or at either edge.'),
  metric: field('Measure', 'The measure being estimated or compared. All kappa values use quadratic weights.'),
  point: field('Estimate', 'The observed value on the original sample. For paired differences a positive value favors the final class.'),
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
  changed: field('Changed', 'Final decisions that differ from the fixed reference, including unlabeled conversations.'),
  missingVotes: field('Unavailable votes', 'Number of decisions that cannot be replayed or compared without the original class probabilities.'),
  scope: field('Group', 'All labeled conversations or just those where the two methods disagree by one class.'),
  bin: field('Margin bin', 'Low is below the margin cutoff. High includes the cutoff and all larger margins.'),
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

for (const name of ['cold', 'warm', 'hot']) {
  const suffix = name[0].toUpperCase() + name.slice(1);
  FIELD_HELP[name] = field(`${suffix} (Method 1)`, `Total renormalized probability of the digits in the ${name} range.`, probability);
  FIELD_HELP[`p${suffix}`] = field(`${suffix} (Method 2)`, `Renormalized probability of ${name} from the letters A, B and C. The three class probabilities add up to one.`, probability);
  FIELD_HELP[`p_${name}`] = FIELD_HELP[`p${suffix}`];
  FIELD_HELP[`class_prob_${name}`] = FIELD_HELP[name];
}
for (const key of ['tau', 'w', 'mu', 'n', 'seed', 'resamples', 'excluded', 'labeledCount', 'compared', 'reviews', 'majority', 'intervalLevel']) {
  FIELD_HELP['report_' + key] = FIELD_HELP[key];
}
for (let digit = 0; digit < 10; digit++) {
  FIELD_HELP[`p_digit_${digit}`] = field(`Digit ${digit}`, `Renormalized probability of digit ${digit} among all digit candidates.`, probability);
}

const aliases: Record<string, string> = {
  topLogprobs: 'top_logprobs', abcOrder: 'order', abc_order: 'order', threshold_low: 'low',
  threshold_high: 'high', label_2: 'label2', final_class: 'finalClass',
  conversation_as_scored: 'textAnonymised', conversation_original: 'textOriginal',
  digit_expectation: 'expectation', top_digit: 'topDigit', class_digit: 'digit.classPredicted',
  class_abc: 'abc.classPredicted', class_range_mass_digit: 'digit.classRangeMass',
  class_range_mass_abc: 'abc.classRangeMass'
};
for (const [name, source] of Object.entries(aliases)) FIELD_HELP[name] = FIELD_HELP[source];

export function dataDictionary() {
  return Object.entries(FIELD_HELP).map(([name, { label, description, range, example }]) => ({
    name, label, description, range: range ?? '', example: example ?? ''
  }));
}
