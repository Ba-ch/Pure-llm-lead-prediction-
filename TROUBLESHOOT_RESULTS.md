# Troubleshooting: Results Tab Shows Nothing

This guide helps diagnose why the Results tab appears blank after scoring completes.

## Quick Diagnostic Checklist

- [ ] Scoring completed with "Done: X success, 0 errors" message?
- [ ] Browser console shows any red errors? (F12 → Console)
- [ ] Can you see the Results tab appears but is empty/blank?
- [ ] Or does it show "No results yet" message?

---

## Step 1: Verify Scoring Actually Completed

**What to check:**

1. Go to **Scoring tab**
2. Look for the status message at the bottom:
   - ✅ **Good**: "Done: 10 success, 0 errors."
   - ❌ **Bad**: Message says "Done: 0 success, X errors" or no message
   - ❌ **Bad**: Progress bar didn't reach 100%

**If scoring didn't complete:**
1. Check API connection: Go to **Settings** tab, click **"Test connection"**
2. If test fails, see [API Connection Issues](#api-connection-issues)
3. If test passes, try scoring again with 1-2 rows

---

## Step 2: Open Browser Console and Check Logs

**How to open console:**
- Windows/Linux: Press **F12**
- Mac: Cmd + Option + I
- Or right-click → Inspect → Console tab

**What to look for:**

Look for logs that start with **`[Scoring]`**, **`[Tabs]`**, or **`[Results]`**:

```
[Scoring] Results saved to state: 10 rows
[Scoring] First result: { id: '1', digit: { score: 75, ... }, ... }
[Tabs] onShow called: results state.results.length: 10
[Results] render called, state.results.length = 10
[Results] Starting chart rendering
[Results] Histogram: 10 scores found
[Results] histCanvas found: true
[Results] classCanvas found: true
[Results] Labels found in 5 of 10 results
[Results] evalHost found: true
[Results] Evaluation panel rendered successfully
```

**Copy these logs:**
1. Right-click console → "Save as..." (or select all and copy)
2. Paste into a text file
3. Share them or look for the patterns below

---

## Diagnosis By Symptom

### Symptom A: "No results yet" message in Results tab

**Logs show:**
```
[Tabs] onShow called: results state.results.length: 0
```

**Meaning:** Scoring completed but `state.results` is empty.

**Causes:**
1. ❌ No data was loaded on Data tab
2. ❌ Scoring run on wrong rows
3. ❌ All rows had errors (not filtered out)

**How to fix:**
1. Go to **Scoring** tab
2. Check status message carefully—does it show "Done: 0 success, X errors"?
3. If yes, click **Errors** tab to see which rows failed and why
4. Common error causes:
   - API rate limit (429) → Wait and retry
   - API key expired → Refresh key in Settings
   - Model doesn't support logprobs → Try different model

---

### Symptom B: Results tab appears but is blank (no content)

**Logs show:**
```
[Results] render called, state.results.length = 10
[Results] Chart rendering error: ...
```

or

```
[Results] Error building eval panel: ...
```

**Meaning:** Data IS there, but rendering failed.

**Specific error messages to look for:**

**Error: "Chart error: Cannot read property 'getContext'"**
- Canvas element not found in DOM
- Fix: Reload the page (Ctrl+R)

**Error: "Cannot read property 'map' of undefined"**
- Data structure is malformed
- Fix: Export results.json from Scoring tab, check structure
- Then try importing back

**Error: "ReferenceError: moment is not defined"** (or similar)
- Missing library
- Fix: Clear cache (Ctrl+Shift+Delete) and reload

**Any other error:**
- Note the exact error message
- Try: Right-click page → "Hard refresh" (Ctrl+Shift+R)

---

### Symptom C: Results tab shows, but only table (no charts/metrics)

**Logs show:**
```
[Results] histCanvas found: false
[Results] classCanvas found: true
```

**Meaning:** Some parts of page rendered, but not all.

**Likely cause:** Page rendering was interrupted.

**How to fix:**
1. Reload the entire page: **F5** or **Ctrl+R**
2. Click **Results** tab again
3. If still broken, try closing and reopening the browser tab

---

### Symptom D: Evaluation metrics missing (but table and charts show)

**Logs show:**
```
[Results] Labels found in 0 of 10 results
[Results] No labels - skipping evaluation metrics
```

**Meaning:** Scoring ran, but none of the rows have a label.

**Why:** You didn't select a label column on the Data tab, or labels were removed during import.

**How to fix:**
1. Go back to **Data** tab
2. Upload your file again
3. Make sure to **select a label column** from the dropdown
4. Click **"Load / refresh"**
5. Check **"Label distribution"** shows your classes
6. Go back to **Scoring** and re-run scoring

---

### Symptom E: Console shows the logs, but no visible errors

**Example logs:**
```
[Results] render called, state.results.length = 10
[Results] Starting chart rendering
[Results] Histogram: 10 scores found
[Results] histCanvas found: true
[Results] Evaluation panel rendered successfully
```

**But Results tab is still blank?**

**This is very unusual. Try:**
1. **Hard refresh**: Ctrl+Shift+R (Windows) or Cmd+Shift+R (Mac)
2. **Clear cache**: F12 → Application (or Storage) → Clear Site Data
3. **Reload page** after cache clear
4. Try the whole workflow again from scratch

If still broken after cache clear, there may be a browser-specific issue. Try:
- Different browser (Chrome vs Firefox vs Safari)
- Incognito/Private mode
- Different device

---

## API Connection Issues

### "Connection OK but no digits in top_logprobs"

**Meaning:** Model doesn't support `logprobs` or `top_logprobs` parameter.

**Models that WORK:**
- OpenAI: `gpt-4o`, `gpt-4o-mini`, `gpt-4-turbo`, `gpt-4`, `gpt-3.5-turbo`
- Anthropic Claude: Most models (note: different API format)
- Other providers: Check their documentation for `logprobs` support

**Models that DON'T work:**
- `gpt-4-turbo-preview` (older version)
- Llama, Mistral, Cohere (most versions don't support logprobs)
- Closed models without API access

**How to fix:**
1. Go to **Settings** tab
2. Change **Model name** to `gpt-4o-mini` (OpenAI's recommended model)
3. Click **"Test connection"** again
4. If it passes, great! If not, try `gpt-4o`

---

### "Connection OK but server replied 401 / 403 (Auth error)"

**Meaning:** API key is invalid, expired, or insufficient permissions.

**How to fix:**
1. Go to your API provider's dashboard (openai.com, etc.)
2. Generate a **new API key**
3. Paste into **Settings** → **API key** field
4. Click **"Test connection"** again

---

### "CORS error" or "TypeError: fetch failed"

**Meaning:** Browser can't reach the server (blocked by CORS, network issue, or no internet).

**How to fix:**

**Option A: Check your internet**
- Open any website in a new tab (e.g., google.com)
- If it loads, internet is fine. Problem is with provider's CORS.

**Option B: Check provider supports CORS**
- If using OpenAI: They support browser requests ✅
- If using a **custom provider or self-hosted model**: May need to enable CORS headers
- Ask your provider to allow `Origin: http://localhost:5173` and `Origin: https://your-domain.com`

**Option C: Use a proxy**
- If provider doesn't support CORS, set up a simple proxy server
- Example: Use `vercel.com` or `replit.com` to host a proxy that forwards requests
- Point the app's **Base URL** to your proxy instead of the provider
- Your proxy keeps the real API key server-side (more secure)

---

## Advanced: Check Request/Response in Network Tab

If you're still stuck, check what the app is actually sending:

1. Open **F12** → **Network** tab
2. Go to **Scoring** tab and click **"Start scoring"**
3. Look for requests to `chat/completions`
4. Click on one → **Response** tab
5. Check if response has `choices[0].logprobs.content[0].top_logprobs`

**Expected response (working):**
```json
{
  "choices": [
    {
      "message": { "content": "7", ... },
      "logprobs": {
        "content": [
          {
            "token": "7",
            "logprob": -0.5,
            "top_logprobs": [
              { "token": "7", "logprob": -0.5 },
              { "token": " 7", "logprob": -1.2 },
              ...
            ]
          }
        ]
      }
    }
  ]
}
```

**Missing logprobs:**
```json
{
  "choices": [
    {
      "message": { "content": "7", ... }
      // ⬆️ NO logprobs field here = model doesn't support it
    }
  ]
}
```

---

## Still Stuck?

**Gather this info:**

1. **Full console output:**
   - F12 → Console → Select all → Copy → Paste into file

2. **Screenshot of Results tab** (showing what you see)

3. **Description of what you did:**
   - Which file did you upload?
   - How many rows?
   - Any errors during scoring?

4. **API provider details:**
   - Which provider? (OpenAI, custom, etc.)
   - Which model?
   - Does "Test connection" pass?

5. **Browser info:**
   - Browser name and version
   - Operating system

Share this info and you'll get faster help!

---

## Common Complete Workflows

### Workflow 1: Everything Works ✅

```
1. Settings: Configure API, test connection → "Connection OK..."
2. Data: Upload CSV, select columns, anonymize, load → see distribution
3. Scoring: Run scoring → "Done: X success, 0 errors"
4. Results: Click tab → see table, charts, metrics
```

### Workflow 2: Small Dataset Debugging ✅

```
1. Settings: Configure API, test connection
2. Data: Create tiny test CSV (2-3 rows with cold/warm/hot labels)
3. Upload to Data tab, select columns, load
4. Scoring: Run scoring on these 2-3 rows only
5. Results: Should see everything with just a few data points
   → If this works, try bigger dataset
   → If this fails, you found the issue (data format, API, etc.)
```

### Workflow 3: No Labels (Just Scoring, No Evaluation) ✅

```
1-3. Same as Workflow 1
4. Results: Table and charts show, but NO evaluation metrics
   → This is NORMAL if you didn't load a label column
   → Go back to Data tab, reload with label column selected
```

---

## Final Checklist Before Contacting Support

- [ ] I can see "Done: X success" message in Scoring tab (not 0 success)
- [ ] I opened the browser console (F12) and looked for errors
- [ ] I verified API key is valid ("Test connection" passes)
- [ ] I tried a small dataset (2-3 rows) first
- [ ] I tried reloading the page (F5 or Ctrl+R)
- [ ] I tried clearing cache (Ctrl+Shift+Delete)
- [ ] I read the GUIDE.md "Data Format" section
- [ ] I checked that my labels are cold/warm/hot (or configured synonyms)

If all checked and still broken, you have enough info to get help!
