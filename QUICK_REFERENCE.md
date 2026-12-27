# Quick Reference Card

## 5-Minute Quickstart

```
1. npm run dev                         # Start local server
2. Settings tab:
   - Paste OpenAI API key
   - Click "Test connection"           # Must pass ✓
3. Data tab:
   - Upload CSV/XLSX with conversations
   - Select conversation column
   - Optionally select label column    # For evaluation
   - Click "Load / refresh"
4. Scoring tab:
   - Click "Start scoring"
   - Wait for progress bar to 100%
5. Results tab:
   - View table, charts, metrics      # Should see results here!
```

---

## Tab-by-Tab Cheatsheet

### Settings Tab
| Field | Example | Notes |
|-------|---------|-------|
| Base URL | `https://api.openai.com/v1` | Must support `/chat/completions` |
| Model | `gpt-4o-mini` | Must support logprobs & top_logprobs |
| API Key | `sk-...` | Stored in sessionStorage by default |
| Token Limit | `max_tokens` | Check provider's param name |
| Concurrency | 3-5 | Higher = faster but pricier |
| Remember Key | ☐ | Check to use localStorage |

**Key action:** Click "Test connection" → Must see "Connection OK..."

---

### Data Tab
| Step | Action | Result |
|------|--------|--------|
| 1 | Upload file (CSV/XLSX/JSONL) | Columns appear in dropdowns |
| 2 | Select conversation column | Required |
| 3 | Select label column | Optional; needed for evaluation |
| 4 | Check masked text | Check likely names, emails and phones. Add custom rules if needed. |
| 5 | Click "Load / refresh" | See distribution + preview |

**Row format in CSV:**
```
bot: Hello, interested?
user: Yes, I want to buy
bot: Great! Here's the price
user: Too expensive, goodbye
```

**Markers:** `bot:`, `user:`, `agent:`, `assistant:` (case-insensitive)

**Label values:** `cold`, `warm`, `hot` (or add synonyms)

---

### Scoring Tab
| Setting | Options | Purpose |
|---------|---------|---------|
| Method 1 | Cold 1–3, warm 4–6, hot 7–9 | Sum each range and use the largest total as a percentage. |
| Position bias sample size (N) | 0 to the number of conversations | Compare both letter orders on a random sample |
| Candidate tokens | 10–20, default 20 | Number requested for the single output token |
| Fixed cascade | Agreement, contradiction, soft vote | Opposite predictions go to review. Parameters come from `src/fusionParams.json`. |
| A/B/C order | abc / cba | Test for position bias |
| Custom prompt | (optional) | Test prompt variations |

**What it does:**
- Method 1: Scores 0-100 (single digit)
- Method 2: Predicts A/B/C (class)
- Fuses results based on rule
- Caches results to avoid duplicate API calls

---

### Results Tab

**Always shows:**
- Results table (scores, classes, predictions)
- Score histogram (0-100 distribution)
- Class distribution (cold/warm/hot counts)

**Shows if labels provided:**
- Metrics: AUC, Brier, ECE, Accuracy, Macro-F1
- Confusion matrices
- Reliability curves
- Inter-rater agreement (if label_2 provided)

**Export:** Click "Download CSV" to save results

---

### Errors Tab

**What it shows:** Misclassified rows (predicted ≠ label)

**Radio buttons:**
- **Method 1 (1-9)**: Show errors from digit-based scoring
- **Method 2 (A/B/C)**: Show errors from letter-based scoring
- **Final fusion**: Show errors from fused result

**Use for:** Debugging why certain conversations are hard to classify

---

## Data Format Examples

### CSV
```csv
conversation,label,label_2
"bot: Need anything?
user: Yes, let's buy now","hot","hot"
"bot: Welcome!
user: Just looking","cold","cold"
```

### JSONL
```jsonl
{"conversation":"bot: Hi\nuser: I want to purchase","label":"hot"}
{"conversation":"bot: Hello\nuser: No thanks","label":"cold"}
```

---

## Troubleshooting Quick Links

| Problem | First Check | Solution |
|---------|------------|----------|
| Results tab blank | F12 console logs | See TROUBLESHOOT_RESULTS.md |
| "No results yet" | Scoring actually completed? | Check Scoring status message |
| Connection fails | Test button output | Re-check API key / Base URL |
| "Unknown labels" | Your label values | Use cold/warm/hot or add synonyms |
| Small sample warning | Row count | Use at least 30 rows for metrics |
| Cache too big | Try clearing | Scoring tab → "Clear cache" |

---

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| F12 | Open browser console (debugging) |
| Ctrl+R | Reload page |
| Ctrl+Shift+R | Hard reload (clear cache) |
| Ctrl+Shift+Delete | Clear all site data |
| Tab / Shift+Tab | Navigate between fields |

---

## Important Concepts

**Method 1 (1-9 score):**
- Input: Single digit 1-9
- Add all probabilities within each digit range. The largest sum determines the class.
- A distribution of 35% cold, 45% warm and 20% hot gives warm with a score of 45.
- Class range probability mass sums renormalized probabilities in fixed ranges (1-3, 4-6, 7-9)

**Method 2 (A/B/C class):**
- Input: Single letter A, B, or C
- Scoring: Argmax of probabilities
- Output: One class (cold/warm/hot)
- Class range probability mass equals the highest renormalized probability

**Bootstrap CI:**
- Resamples data 1000 times
- Gives 95% bootstrap interval
- Wider interval = less stable metric = less trust it
- With < 30 samples, CIs are very wide

---

## Metrics Explained (1-Liner Each)

| Metric | Meaning | Range | Good |
|--------|---------|-------|------|
| **AUC** | Can model distinguish hot from non-hot? | 0.0-1.0 | > 0.7 |
| **Brier** | Avg squared error of probabilities | 0.0-1.0 | < 0.2 |
| **ECE** | Are probabilities actually accurate? | 0.0-1.0 | < 0.1 |
| **Accuracy** | Percent correct on 3-class task | 0.0-1.0 | > 0.6 |
| **Macro-F1** | Avg F1 across all classes | 0.0-1.0 | > 0.6 |
| **Kappa** | Inter-rater agreement beyond chance | -1.0-1.0 | > 0.6 |

---

## Cost Estimation

**Per-row cost:**
- 1 token output (required)
- 1 API call per method (2 calls total)
- Typical cost: $0.00005 - $0.0005 per row (GPT-4o-mini)

**Example:** 1000 rows = 2000 API calls = ~$0.10-$0.50

**To save costs:**
- Reduce concurrency (slower, cheaper)
- Use cheaper model (gpt-3.5-turbo is 10x cheaper)
- Use cache: If you re-run same data, cached results are free
- Reimport a results JSON export to replay the cascade without new API calls.

---

## Files Reference

| File | Purpose |
|------|---------|
| `GUIDE.md` | Complete guide with all details |
| `TROUBLESHOOT_RESULTS.md` | Debugging Results tab issues |
| `QUICK_REFERENCE.md` | This file |
| `src/prompts/v1.txt` | Method 1 (1-9) system prompt |
| `src/prompts/abc.txt` | Method 2 (A/B/C) system prompt |
| `.github/workflows/deploy.yml` | GitHub Pages auto-deploy config |

---

## Common Commands

```bash
npm run dev              # Dev server (localhost:5173)
npm run build            # Production build
npm test                 # Run tests
npm run fusion:validate -- validation.json  # Select settings on validation data only
npm run fusion:evaluate -- test.json        # Evaluate a separate test set with saved settings
npm run preview          # Preview built app locally
npm run build && npm run preview  # Build then preview
```

---

## Browser Support

✅ Works: Chrome, Firefox, Safari, Edge (latest versions)
⚠️ Check: IE 11 (not supported)

**Requirements:**
- IndexedDB support (for caching)
- Fetch API support
- ES2022+ support

---

## Need Help?

1. **Read GUIDE.md** → Full documentation with all details
2. **Read TROUBLESHOOT_RESULTS.md** → Specific debugging for Results tab
3. **Open F12 console** → Look for `[Results]`, `[Scoring]`, `[Tabs]` logs
4. **Check TROUBLESHOOT_RESULTS.md "Advanced" section** → Check Network tab requests

---

**Version:** 1.0  
**Last Updated:** 2026-12-22  
**Stability:** Tested with 64/64 unit tests passing
