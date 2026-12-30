# ConversaScore — User Guide

ConversaScore uses language model log probabilities to assess a prospect’s readiness to act at the end of a conversation. Both scoring methods consider changes in motivation and the context of the exchange. You can import chatbot conversations, phone call transcripts, email threads, SMS exchanges and other text conversations. Transcribe audio before importing it.

## Table of Contents

1. [Quick Start](#quick-start)
2. [Full Workflow](#full-workflow)
3. [Data Format](#data-format)
4. [Understanding Results](#understanding-results)
5. [Troubleshooting](#troubleshooting)
6. [Concepts](#concepts)

---

## Quick Start

Already have a saved run? Skip model setup and [reopen the scoring JSON](#save-and-reopen-a-run-without-new-model-calls).

### 1. Install and run

```bash
npm install
npm run dev
```

The app opens at **http://localhost:5173**

### 2. Configure API credentials (Settings tab)

- **Base URL**: `https://api.openai.com/v1` (or your provider)
- **Model name**: `gpt-4o-mini` (or any OpenAI-compatible model)
- **API key**: Your OpenAI key (or provider key)
- **Token limit parameter**: Choose `max_tokens` or `max_completion_tokens` based on your provider
- Click **"Test connection"** to verify everything works

### 3. Upload data (Data tab)

- Choose a **CSV, XLSX, or JSONL** file
- Select the **conversation column** (required)
- Optionally select one **Label column** for evaluation
- Review **anonymization** and add custom patterns if needed.
- Click **"Load / refresh"**

### 4. Run scoring (Scoring tab)

- Review the fixed digit ranges and the soft vote weight.
- Check the fixed cascade settings shown in Scoring.
- Click **"Start scoring"**
- Wait for progress bar to complete
- Click **Export JSON** to save this run as `results.json` before refreshing or closing the app.

### 5. View results (Results tab)

- See the **results table** with Method 1 scores, predictions, and class range probability mass
- Review **score histograms** and **class distribution**
- If labels were provided, see **evaluation metrics** (AUC, macro-F1, confusion matrices, etc.)

---

## Full Workflow

### Step 1: Settings Tab

**What it does:**
- Configure LLM provider credentials
- Test connection to verify setup

**Required fields:**
- Base URL (must support OpenAI-compatible `/chat/completions` endpoint)
- Model name (e.g., `gpt-4o-mini`, `gpt-4`, etc.)
- API key (stored securely in sessionStorage by default; use "Remember on device" for localStorage)

**Test connection button:**
- Sends a small test request asking the model to reply "5"
- Checks for CORS, auth, and logprobs support
- Displays clear error messages if anything fails

**Key settings:**
- **Concurrency**: How many API calls to make in parallel (default 3). Higher = faster but more expensive.
- **Timeout**: How long to wait per call (default 30s). Increase if you have slow connection.
- **Token limit parameter**: Some providers use `max_tokens`, others use `max_completion_tokens`.

---

### Step 2: Data Tab

**What it does:**
- Load conversations from CSV/XLSX/JSONL files
- Configure data columns
- Anonymize sensitive information before sending to API

**File format requirements:**

**CSV or XLSX:**
```
conversation,label
"agent: Would you like to book a visit for Monday?
user: Yes, please book the 2 pm slot.","hot"
"bot: What brings you here?
user: Just browsing","cold"
```

**JSONL (one JSON object per line):**
```json
{"conversation":"agent: Would you like to book a visit for Monday?\nuser: Yes, please book the 2 pm slot.","label":"hot"}
{"conversation":"bot: What brings you here?\nuser: Just browsing","label":"cold"}
```

**Conversation format:**
Use one row per conversation. In the conversation cell, put each message on a new line, oldest first.
```
user: I work late. Do you have any evening classes?
agent: We have a Tuesday class at 7 pm.
user: That works for me. Please sign me up.
```

Use `user:` for the prospect, `agent:` for a human representative and `bot:` for a chatbot.

**Label values:**
- `cold` (or synonyms: froid, 0)
- `warm` (or synonyms: tiède, tiede, 1)
- `hot` (or synonyms: chaud, 2)

You can customize synonyms in the **Label synonyms** section.

**Anonymization:**
- Local rules mask likely names, emails and phone numbers before either request. Name detection is approximate. Check for missed names and unintended matches.
- ✓ Emails: Removes or masks email addresses
- ✓ Phone numbers: Removes or masks phone numbers with international support
- ✓ Custom regex: Add patterns like `\bcustomer[ ]?id[ ]?\d+\b` to mask customer IDs

Anonymization happens **before data is sent to the LLM**. This is crucial for privacy.

**Preview:**
After clicking "Load / refresh", you see:
- **Label distribution**: How many samples in each class (cold/warm/hot)
- **Warning** if any class has < 10 examples (small sample = less reliable)
- **Before/after anonymization** for the first 3 rows

---

### Step 3: Scoring Tab

**What it does:**
- Runs both scoring methods on your data
- Caches results to avoid duplicate API calls
- Displays progress and handles errors

**Prompts:**

Both English system prompts follow the prospect's motivation across the entire conversation, which can be in another language. Each prompt infers the domain and the prospect's goal from that row. It then identifies which actions advance the goal in that setting. A visit can be a meaningful commitment in housing, while a pilot can play that role in software procurement.

The model updates its assessment after each user turn. An accepted booking survives a polite closing. A cancellation can reverse it, and a later decision to reschedule can restore it. Each method returns a single rating for the end of the exchange. The application makes no extra requests per turn.

Try [12 fictional conversations](docs/examples/motivation.jsonl) in **Data** using `conversation` as the text column and `label` for the illustrative expected class. The three housing examples cover hesitation, acceptance and withdrawal. Use a separate labeled dataset to measure accuracy.

1. **Method 1 (1-9 scale)**: Asks the LLM to score intent on a 1-9 scale in a **single token**
   - File: `src/prompts/v1.txt`
   - Add the probabilities of digits 1–3 for cold, 4–6 for warm and 7–9 for hot.
   - The class with the largest total wins. Its percentage is the score.

2. **Method 2 (A/B/C)**: Asks the LLM to choose A, B, or C
   - File: `src/prompts/abc.txt`
   - Scoring: Class = argmax probability
   - Result: One of {cold, warm, hot}

Both methods are run on **every conversation**, and their results are **compared**.

**Configuration:**

- **Fixed cascade** keeps matching predictions, sends opposite predictions to review and always combines neighboring classes by soft voting. The weight `w` controls Method 1’s share of the vote.

- **A/B/C order**: 
  - `abc` (default): A=cold, B=warm, C=hot
  - `cba` (bias test): C=cold, B=warm, A=hot (reverses positions to test position bias)

- **Rows to score** under **Execution** limits the run to the first rows in file order. Enter 50 to score the first 50 loaded conversations, or leave it blank to score all loaded conversations. The remaining rows stay loaded for future runs.

- **Position bias sample size (N)** selects a random sample from the rows chosen for scoring without replacement. Each sampled conversation with a prediction is also evaluated in the other order. Set N to zero to skip this check. The agreement rate and quadratic weighted Cohen’s kappa use only successful pairs.

- Open **Method 1 · Digits 1–9** or **Method 2 · A/B/C** to see the original signals and edit the prompt. Each editor has its own **Restore original** button. Changes last for this session and apply when you start scoring again. Each method caches its own prompt separately.
- Edit ABC descriptions in their original order. For reversed scoring and the position bias check, keep the headings `A = cold`, `B = warm` and `C = hot` on separate lines. The app swaps the descriptions automatically. Both methods keep their single-character output instruction.

**Progress:**
- Shows live progress bar and row count
- Retries on network errors (429, 5xx) with exponential backoff
- Can cancel any time with **"Cancel"** button

#### Save and reopen a run without new model calls

1. When the run finishes, go to **Scoring** and click **Export JSON**. Keep the downloaded `results.json` file. Save a separate file for each run you want to revisit.
2. To reopen it later, go to **Scoring**, click **Import JSON** and choose that file. Open **Results** to review the report. You can also select the same file in **Data** and click **View results**.

Both paths use the saved probabilities and fusion weights to recalculate predictions and rebuild the report in your browser. You can skip model setup, column mapping and **Start scoring**. Importing a saved run makes no inference requests.

The JSON includes the conversations as scored, recorded settings, results, position bias summary and data dictionary. Leave **Include original conversation text in exports** unchecked to omit the separate copy of the original text. Review the scored text before sharing the file. The importer also accepts older JSON arrays of results.

#### Other controls

- **Export detailed CSV** includes the conversation as scored and the calculations. Original text is optional. CSV downloads include a separate `data-dictionary.csv`. If the browser blocks a second download, select **Data dictionary CSV**.
- Focus or hover over the **i** beside a field for help. Escape dismisses the explanation.
- **Clear cache**: Delete IndexedDB cache to force re-evaluation

---

### Optional validation of the cascade weight

Prepare two separate labeled datasets before scoring. Use the same model, prompt and label mapping for both. Save each run with **Export JSON**. Use only the validation export for selection.

```sh
npm run fusion:validate -- validation.json
npm run fusion:evaluate -- test.json
```

The first command writes `src/fusionParams.json`. The second command reads the frozen settings and reports test metrics and comparisons without saving changes. Both work locally on saved predictions. Rebuild a deployed app to pick up a changed settings file. Until validation, the app marks its initial settings as provisional.

A scoring run records SHA-256 fingerprints for its two prompts, the scoring version and the bias seed. A provider may return a model alias without an exact snapshot. For repeat experiments, keep the original prompt text and choose a pinned model when possible.

### Step 4: Results Tab

Under **Conversation results**, set either **Fusion weight** between 0 and 1 or move the slider. The other weight adjusts automatically. Choose **Apply weights** to recalculate the entire run from saved probabilities, including charts, metrics and exports. Only neighboring predictions can change. Matching predictions stay fixed and opposite ones stay in review. **Reset weights** restores the original split for this run.

Adjusted results are exploratory. The adjustment leaves new runs and validation settings unchanged. Use **Export JSON** on Scoring to save both the applied and original weights.

Use the small **i** in each table heading to read the column definition. Search by row ID or conversation text, then combine status, final class, human label, method agreement, method predictions and Method 1 score limits. **Hide filters** collapses the controls while keeping your filters and current page. **Show filters** brings them back. **Clear filters** restores all rows even when the controls are hidden.

Choose 10, 25, 50 or 100 rows per page. Both Results CSV downloads include all matching rows across pages. Charts and evaluation metrics use the full run.

**What it shows (always):**

- **Results table**: One row per conversation with:
  - `score`: 0-100 Method 1 score from Method 1
  - `class_digit` identifies the range with the largest probability sum.
  - `class_range_mass_digit` and `class_range_mass_abc` show class range probability mass for each method.
  - `class_prob_cold`, `class_prob_warm` and `class_prob_hot` give the three digit-range totals.
  - `status` records success, an invalid conversation or a processing error. Open **View conversation** to inspect the transcript and calculations.
  - `p_cold`, `p_warm`, `p_hot`: Probabilities from Method 2 (A/B/C)
  - `agreement`: Whether both methods agree
  - `gap`: Class difference between methods (0=same, 1=adjacent, 2=far)
  - `final_class` gives the cascade decision.
  - `step` identifies how the decision was reached. Only a soft vote has a `fusedMass` value.
  - `w` records the weight of Method 1 in a soft vote.
  - `label`: True label (if provided)

- **Score histogram**: Distribution of scores 0-100

- **Class distribution**: How many samples predicted as cold/warm/hot (compares both methods)

**What it shows (if labels provided):**

- **Evaluation metrics** (with 95% bootstrap intervals):
  - **AUC**: Binary classification (hot vs non-hot)
  - **Brier score**: Probabilistic calibration error
  - **ECE** (Expected Calibration Error): Are predicted probabilities accurate?
  - **Accuracy**: Percent correct on 3-class task
  - **Macro-F1**: Unweighted mean F1 across all classes

- **Paired comparison** (Method 1 vs Method 2):
  - ΔAUC: Difference in AUC
  - ΔMacro-F1: Difference in macro-F1

- **Global coverage** counts automatic classifications over all submitted rows, including errors and invalid input. **Valid-case coverage** divides the same count by successful pairs. Accuracy, macro-F1 and quadratic weighted kappa use only classified conversations with a human label. Method agreement and gap counts refer to the two original predictions, including cases sent to review.
- Inspect both methods alone, the cascade without soft voting, the cascade without review, and the extra mass requirement. These comparisons leave the final decision unchanged.

- **Confusion matrices**: Rows = true label, columns = predicted label
  - Diagonal shows correct predictions
  - Off-diagonal shows errors

- **Reliability curves**: 
  - X-axis: Predicted probability
  - Y-axis: Observed frequency of "hot" label
  - Perfect model is a straight line from (0,0) to (1,1)
  - If curve is below the line, the model overestimates the hot rate

- **Inter-rater agreement** is available for saved scoring results that include a second human label.
  - Weighted Cohen's kappa (quadratic): Ordinal agreement metric (0-1)
  - Raw agreement: Simple percent match

---

### Model comparison for a paper

1. Score the same conversations in the same source order for each model. Keep labels, prompts, scoring settings and weights consistent when comparing models. Clear Results filters before exporting if you want the complete run.
2. Save one **Download detailed CSV** per run from **Results**. Original text is unnecessary. **Download CSV** also works, with shorter excerpts for matching. Older summary files may lack the model name or prompt fingerprints.
3. Open **Model comparison**, add the run CSVs together or individually, edit the run names and choose **Compare runs**. Files are processed locally. The comparison uses the recorded final predictions and makes no model calls.
4. Check **Conversation matching** and **Coverage** before reporting results. IDs must be unique within each file. The app excludes IDs missing from a run, conflicting conversation text and conflicting human labels. Verify the source rows yourself if full text was unavailable. Filtered exports describe only the uploaded rows.
5. Use **Final class on shared conversations** for direct comparisons. Every run must have a human label and an automatic decision on each included conversation. Reviews, invalid rows and errors reduce global coverage. The separate within-run table uses each run’s own eligible rows. Agreement between models also includes unlabeled conversations.
6. Paired differences subtract the second run from the first on the same rows. The 95% percentile intervals use 1,000 resamples with seed 42. Omitted draws are reported for undefined statistics. Intervals are unadjusted for multiple comparisons.
7. Export the full report as Markdown, LaTeX or JSON, individual tables as CSV, and figures as SVG or 300 dpi PNG. Reports include the source filenames and run names. Conversation text stays out of the report.

## Data Format

### Conversation Format

Keep the speaker labels at the start of each line. Check how **Data** interprets them in the preview.

| Examples of input labels | Label sent for scoring | How the default prompts use it |
| --- | --- | --- |
| `Customer:`, `Buyer:`, `Client:`, `Prospect:`, `User:` | `user` | Assess this person’s motivation and decisions. |
| `Sales:`, `Sales rep:`, `Commercial:`, `Conseillère:`, `Agent:`, `Bot:` | `bot` | Use the offer or question to interpret the customer’s response. |
| `Speaker A:`, `Speaker B:`, recognizable names | `speaker 1`, `speaker 2` | Infer each speaker’s role from the full exchange during scoring. |

The same labels work in the `role` field of JSONL message arrays. A numbered speaker keeps the same identifier within a conversation. The number indicates order of appearance only. The model receives the text without a separate request to identify speakers.

```
bot: Hello, I'm here to help you find a product.
user: I'm interested in your premium plan.
bot: Great! Let me show you the features.
user: How much does it cost?
bot: It's $99 per month. Would you like to try it?
user: Yes, let me sign up!
```

Role labels are case-insensitive. They can follow timestamps such as `[09:15] Customer:`. When there are no speaker labels, the text is marked `unattributed`. Both default prompts use context to distinguish requests from offers. For ambiguous conversations, add explicit roles in your file and reload it. Empty rows and exchanges containing only identified staff or bot messages remain in the results as invalid and use no model calls.

**Anonymization replacements:**
- `[EMAIL]` for email addresses
- `[PHONE]` for phone numbers
- `[REDACTED]` for custom regex matches

Example after anonymization:
```
bot: Hi, we received your inquiry from [EMAIL]
user: Yes, I called from [PHONE]. I want to buy.
```

---

## Understanding Results

### Scores and Classes

**Method 1 (1-9 scale):**
- LLM picks a single digit 1-9
- Method 1 requests 20 alternatives and trims surrounding whitespace. It converts single Unicode decimal digits to their ASCII equivalents before scoring. For example, ٣, ３ and 3 all represent digit 3. Only values 1–9 are eligible, and each uses its highest log probability across all forms.
- If the first choice is invalid, usable alternatives still count. Three consecutive responses without a valid digit lead to `invalid_output` and manual review.
- The scoring summary counts provider calls, first choices recovered from alternatives and outputs that failed after retries. The browser console records distinct rejected tokens and their Unicode code points. Cache hits require no API calls.
- To apply the revised filtering to an old run, score the original conversations again. Saved probabilities alone cannot recover the original candidate tokens.
- A conversation with 35% cold, 45% warm and 20% hot receives class **warm** and score **45**. The strongest single digit can belong to a different range.
- A high score means a high probability for the predicted class, including cold. Hot detection uses only the sum for digits 7–9.
- New runs use the 1–9 prompt and a separate Method 1 cache. When you import an older JSON file, the app discards digit 0 and rescales the remaining probabilities to total 100%. Rows with no remaining probability are marked invalid and need a new scoring run.

**Method 2 (A/B/C):**
- LLM picks A, B, or C
- Probability = sum of log probabilities renormalized
- Class = argmax (A=cold, B=warm, C=hot)
- Class range probability mass equals the highest renormalized probability

### Metrics Explained

**AUC (Area Under the Curve):**
- Measures discrimination: Does the model give higher scores to "hot" than "non-hot"?
- 0.5 = random, 1.0 = perfect
- Threshold-independent

**Brier Score:**
- Mean squared error between predicted probability and true label
- 0.0 = perfect, 1.0 = worst
- Lower is better

**ECE (Expected Calibration Error):**
- Are predicted probabilities accurate?
- If model says "80% hot", is that outcome hot ~80% of the time?
- 0.0 = perfectly calibrated, 0.25 = very miscalibrated

**Macro-F1:**
- F1 score averaged across all 3 classes
- Gives equal weight to cold, warm, hot
- 0.0 = worst, 1.0 = perfect

**Confusion Matrix:**
```
            Predicted
            cold  warm  hot
  cold      TP    FP    FP
  warm      FN    TP    FP
  hot       FN    FN    TP
```
- Diagonal = correct predictions
- Off-diagonal = errors
- Read as: "Of all true [row], how many predicted as [column]?"

**Reliability Diagram:**
- Plots predicted probability vs observed frequency
- Perfect model: straight diagonal line
- If dots are above line: the observed hot rate exceeds the prediction
- If dots are below line: the observed hot rate is below the prediction

**Cohen's Kappa (Quadratic):**
- Measures inter-rater agreement beyond chance
- Uses **quadratic weights** so an off-by-1 error is penalized less than off-by-2
- 0.0 = random, 1.0 = perfect agreement
- Good for ordinal data (cold < warm < hot)

---

## Troubleshooting

### "No results yet" in Results tab after scoring completes

**Symptoms:**
- Scoring finishes with "Done: X success, 0 errors"
- Clicking Results tab shows blank or "No results yet"
- No table, charts, or metrics

**How to diagnose:**
1. **Open browser console** (F12 → Console tab)
2. Look for messages like:
   ```
   [Scoring] Results saved to state: 10 rows
   [Tabs] onShow called: results state.results.length: 10
   [Results] render called, state.results.length = 10
   ```
3. If you see these logs, the data IS being saved. Check for rendering errors:
   ```
   [Results] Chart rendering error: ...
   [Results] Error building eval panel: ...
   ```

**Solutions:**

**A) Results are empty (state.results.length = 0)**
- Check the Scoring tab to confirm scoring actually completed
- Look for red error messages in the status area
- Try a smaller dataset (1-2 rows) to isolate the problem
- Check API key is valid: Go to Settings and click "Test connection"

**B) Charts fail to render**
- Charts need visible canvas elements in the DOM
- Try right-clicking → Inspect → check if canvas elements exist
- If missing, the tab rendering might be incomplete
- Clear browser cache (Ctrl+Shift+Delete) and reload

**C) Evaluation metrics missing**
- This only appears if at least one row has a `label` value
- Check your Data tab: Did you select the label column?
- If selected, check the "Label distribution" preview on Data tab
- Make sure label values are recognized (cold/warm/hot or synonyms)

**D) Still blank?**
- Check the **Errors tab** to see if there were per-row failures
- Look at the full console output (all [Results] logs)
- Try exporting results.json and check if it has data
- Try importing the JSON back; click Results tab again

---

### "Connection failed" in Settings tab

**Test connection button shows error:**

**CORS error:**
- Your API provider doesn't allow browser requests
- **Solution**: Set up a personal proxy server that forwards requests, then point "Base URL" to your proxy

**Auth error (401 / 403):**
- API key is invalid or expired
- **Solution**: Regenerate your API key from the provider's dashboard

**No logprobs in response:**
- The model doesn't support `logprobs` or `top_logprobs`
- **Solution**: Try a different model (e.g., GPT-4o or GPT-4o-mini support it)

---

### "No data. Import a file first"

**You tried to start scoring before loading data:**
1. Go to **Data tab**
2. Upload a CSV/XLSX/JSONL file
3. Select the **conversation** column
4. Click **"Load / refresh"**
5. Then go back to **Scoring** tab

---

### Results show, but numbers look wrong

**Symptoms:**
- Scores are all 0, all 100, or all the same
- Unexpected class range probability mass
- Confusion matrix doesn't make sense

**Common causes:**

1. **Model always says the same digit:**
   - Check the system prompt in Scoring tab
   - Try the connection test again
   - Try a different model

2. **Check the winning range**
   - Open the conversation details and compare the three range totals. Equal totals use cold, warm, hot order.

3. **Labels not normalized:**
   - Go back to Data tab
   - Check "Label synonyms" are correct
   - Reload data

4. **Small sample size:**
   - Metrics are unreliable with < 30 samples
   - Bootstrap CI will be very wide
   - Try with more data

---

### "Unknown labels" error on Data tab

**You have label values the app doesn't recognize:**

```
Unknown labels: label row 5: "uncertain", label row 10: "maybe"
```

**Solution:**
1. Go back to your CSV/XLSX file
2. Check what values are in the label column
3. Either:
   - Fix them to be: `cold`, `warm`, or `hot`
   - Or add synonyms in the Data tab (e.g., uncertain → warm)
4. Reload the file

---

### Browser console shows errors I don't understand

**How to copy console logs for debugging:**
1. Open browser console (F12)
2. Right-click → Select all → Copy
3. Paste into a text file
4. Look for lines starting with `[Results]`, `[Scoring]`, `[Tabs]`
5. The sequence of logs shows what happened

**Example good sequence:**
```
[Scoring] Results saved to state: 5 rows
[Tabs] onShow called: results state.results.length: 5
[Results] render called, state.results.length = 5
[Results] Starting chart rendering
[Results] Histogram: 5 scores found
[Results] histCanvas found: true
[Results] classCanvas found: true
[Results] Labels found in 5 of 5 results
[Results] evalHost found: true
[Results] Evaluation panel rendered successfully
```

**Example bad sequence (missing results):**
```
[Tabs] onShow called: results state.results.length: 0
[Results] render called, state.results.length = 0
```
→ Scoring didn't save results. Check Scoring tab status.

---

## Concepts

### Why two methods?

**Method 1 (1-9 scale):**
- Simple: One number per conversation
- Intuitive: Scales from 0-100
- The three class range totals add up to one.

**Method 2 (A/B/C):**
- Discrete: Exact class prediction
- Robust: Less influenced by edge digits
- Comparison: Can check if both methods agree

By running both and comparing, you get:
- Check whether both methods agree
- Validation: If they disagree, something interesting might be happening
- Flexibility: Choose which method works best for your use case

### Why bootstrap intervals?

Traditional metrics assume infinite samples. With small datasets (< 100 rows), small changes in data cause big changes in metrics.

**Bootstrap:**
1. Resample your data with replacement 1000 times
2. Compute metric on each resample
3. 2.5th and 97.5th percentile = 95% CI
4. Wide CI = metric is unstable, trust it less

This is especially important when evaluating on the same dataset you're tuning on.

### Why anonymization before API call?

The browser sends data **directly to the LLM provider's servers** (no intermediary). To protect privacy:

1. Remove emails, phone numbers, customer IDs
2. Remove names, locations, sensitive context
3. Send only the conversation structure (bot/user messages)

This way, the provider sees intent signals but not personally identifiable information.

### Why IndexedDB caching?

- **Cache key**: SHA-256 hash of (conversation, model, base URL, prompt, method)
- **Avoids duplicate calls**: Same conversation with same settings uses cached result
- **Offline re-evaluation** replays both saved predictions with the recorded cascade settings. Older exports use the current defaults, so their final decisions can change.
- **Cost savings**: Don't re-call API for identical inputs

---

## Tips & Best Practices

1. **Start small:** Test with 5-10 rows before running on 1000
2. **Test connection first:** Always click "Test connection" after changing settings
3. **Anonymize thoroughly:** Review before/after preview on Data tab
4. **Validate labels:** Check label distribution shows reasonable class counts
5. **Don't tune vote weights on test data:** Use bootstrap CIs to avoid overfitting
6. **Check coverage alongside macro-F1.** Sending difficult cases to review affects which predictions are evaluated.
7. **Large samples are better:** < 30 labeled rows = unreliable metrics
8. **Monitor API costs:** Concurrency × rows = total calls; 1000 rows at concurrency 10 = fast but expensive

---

## Commands

```bash
npm install          # Install dependencies
npm run dev          # Local dev server (http://localhost:5173)
npm run build        # Production build to dist/
npm run preview      # Preview production build locally
npm test             # Run all tests
npm test -- --ui     # Run tests with interactive UI
```

---

## Deployment to GitHub Pages

1. Push code to GitHub
2. Enable GitHub Actions in repository settings
3. Set up GitHub Pages to use GitHub Actions as source
4. `.github/workflows/deploy.yml` will auto-build and deploy on each push

The deployed app URL will be:
- `https://your-username.github.io/repository-name/` (sub-path)
- Or `https://your-domain.com/` (if custom domain configured)

---

## Article results

Open **Results** after scoring or importing results in **Scoring**. The page shows the latest run. To view an earlier run, import its saved JSON file again. New runs record the source filename. For older exports the import filename identifies the dataset when available. Refreshing the app clears the session history, so save scoring exports for later use.

**Conversation results** opens directly below the Results heading. Search, filter, page through transcripts or download individual results. Collapse the table to reach **Main results**. Table filters do not change the article sample.

**Main results** shows counts, shared performance, paired comparisons, confusion matrix, per-class quality, cascade decisions, changed conversations and error distances. The **Row-normalized** toggle also applies to the two matrices in **Supporting analyses** and to manuscript downloads.

Each figure has SVG and 300 dpi PNG downloads. Each report table has CSV and JSON downloads. Markdown and LaTeX use the active matrix view and omit IDs, the full sensitivity grid and screen-only indicators. LaTeX requires the booktabs and graphicx packages. Changed-conversation CSV and JSON files contain IDs, so review them before sharing. See [article changes and verification](docs/article/README.md) for the calculation conventions, tests and screenshots.

### Data and verification

`computeFinalEvaluation(rows, config)` accepts successful application rows with both method results, or compact `EvaluationConversation` records with codes 0 (cold), 1 (warm) and 2 (hot). Compact records should provide the fixed reference decision and step. Include the original `digit` and `abc` objects to replay every soft vote. For hot detection alone, compact rows can provide `m1Hot` (the Method 1 hot range probability) and `pHot` (the Method 2 hot probability), both from zero to one. Optional `human2` and `biasClass` supply the second reviewer and the remapped opposite-order prediction. Unavailable evidence is never inferred from the predicted class.

The private 61-row regression can be run with a scoring export, with original conversation text unchecked. Use the ignored path `tests/fixtures/results-61.json` or set an explicit path in PowerShell.

```powershell
$env:FINAL_EVALUATION_61 = 'C:\path\to\results.json'
npm.cmd test -- tests/finalEvaluation.regression.test.ts
```

The regression checks the original Method 2 metrics and compares the updated evaluation with independent standalone calculations on a full scoring export. It skips when the default fixture is absent and fails if an explicitly configured file cannot be read.

## Security & Privacy

- **API key stored in sessionStorage by default** (cleared on tab close)
- Use "Remember on device" for localStorage if you trust the device
- Click "Clear key" button to manually remove
- Conversations are sent to your configured LLM provider (not through Anthropic servers)
- Anonymize sensitive data **before importing** (emails, names, IDs)
- Use a **capped-spending API key** or a **personal proxy** that keeps the real key server-side

---

For more info, see [README.md](README.md).
