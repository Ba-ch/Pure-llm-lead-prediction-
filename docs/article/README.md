# Article results and verification

## Current digit scoring

Method 1 sums the digit probabilities for each fixed range (1–3 cold, 4–6 warm, 7–9 hot) and selects the largest total. For example, 35% cold, 45% warm and 20% hot yield warm with score 45. All neighboring disagreements use a weighted soft vote, while opposite classes still go to review. The older illustration contains four rows with probability only on digit 0. Importing it on the 1–9 scale marks these rows invalid. The example gives 28 automatic decisions across 32 submissions, or 87.5% global coverage and 100% valid-case coverage. The historical screenshots and measurements below were captured before this scoring change.

## Why Macro-F1 differed

The former **Evaluation vs. label** cards passed a bootstrap result to `metric()`, which printed `ci.mean`. That is the mean over resampled datasets. The performance table printed the observed macro-F1 on the original rows. Macro-F1 is nonlinear, so those values can differ even when the rows are identical.

The old cards also used all labeled successful conversations. Shared comparisons exclude conversations sent to review. The report now distinguishes shared and standalone estimates, keeps the observed score as the point estimate, and gives a data-dependent footnote for differences. The earlier bootstrap mean is identified separately when it differs at the configured precision. Both calculations use the same convention for unsupported classes. Each missing class contributes zero F1.

For example, on the **synthetic verification fixture only**, Method 1 had an observed Macro-F1 of 0.478 on 30 shared decisions and 0.465 on 31 standalone decisions. The earlier card would have shown the bootstrap mean of 0.454 on the latter set. These values describe the fixture and are not estimates for the private dataset.

## Changes

- **Run identity.** The source name is recorded with the model configuration. Each score or import remains a separate in-memory run. Selectors change the report and the conversation browser together. Older imports use the filename if they lack a recorded dataset name. If no identity is available, an unnamed run is listed separately. The source filename is the dataset key, so use distinct names for unrelated datasets.
- **Provider comparison.** A separate panel uses the intersection of unique, labeled and classified IDs with matching human labels in the same dataset. Conflicting nonempty scored text excludes a match. Repeated runs remain separate. No comparison is displayed when the intersection is empty.
- **Page order.** Main results start with distributions, observed performance and paired differences. The final matrix and class metrics precede the merged step counts, corrections and ordinal errors. Methods, supporting analyses and conversation details open separately. The same normalization toggle controls all matrices.
- **Denominators.** Global coverage includes all submissions. Valid-case coverage includes all successful pairs, including unlabeled cases. Reviewed cases remain in the coverage denominator. Quality requires human labels. All systems use identical rows for shared results. Standalone results appear only when the labeled row sets differ. In the step table, accuracy uses labeled decisions in that step.
- **Conditional content.** Empty analyses, zero-count steps and unnecessary coverage columns are omitted. Baseline, rare-class and small-sample notes depend on the selected run. Undefined cells have reasons. An unsupported class displays a dash for its class metrics while retaining its contribution to the aggregate. Provisional status appears only on screen when explicitly recorded.
- **Configuration.** [Display constants](../../src/articleConfig.ts) control the sample warning, rare support cutoff, metric precision and percentage precision. Article settings come from the existing evaluation metadata. An older scoring run with different saved settings is identified in the methods box. The report replays the configured weight for all ablations and provider comparisons. A change in display never tunes a parameter.
- **Supporting analyses.** The report includes method matrices, hot detection with intervals, calibration, paired method statistics, gaps, ablations, sensitivity, available reviewer and position-bias pairs, and the score histogram. Ablation equivalence compares whole ordered prediction vectors including review. Sensitivity shows extrema, spread, fixed-setting position and changed counts. Only CSV and JSON provide the full grid.
- **Consistency.** [Checks](../../src/articleChecks.ts) run on every render and selection change. They check counts, matrix supports, step accuracy denominators, displayed estimates, ablation results and the reference grid cell. The interface reports mismatches without overwriting any measurement. Bootstrap diagnostics report omitted draws without changing the draws, sorting, percentile selection or returned evaluation schema.
- **Exports.** CSV and JSON reproduce table formatting and retain IDs for the changes table. Markdown and LaTeX export the current matrix view and applicable main and supporting tables, including analyses inside collapsed panels. They exclude IDs, hidden analyses, the grid, buttons and provisional status. Filenames use the dataset, provider, table or figure name and sample size. SVG figures use direct labels and print-sized text. PNGs are rasterized and tagged at 300 dpi.

## Acceptance results

All ten scenarios in [the acceptance suite](../../tests/article.test.ts) passed. The suite renders the page and compares visible values with CSV, JSON and Markdown, checks LaTeX structure, verifies captions, and checks conditional sections and warnings.

| Scenario | Verified behavior | Result |
| --- | --- | --- |
| Full coverage | One performance table, no review step or redundant coverage | Pass |
| Reviews | Shared and standalone samples differ, coverage retains reviewed rows | Pass |
| Unlabeled cases | Counts and quality denominators are distinct, empty quality analyses disappear | Pass |
| No support or predictions | Distinct reasons for missing class values and undefined precision | Pass |
| Rare classes | A note accompanies each affected class and hot metric | Pass |
| Small and large samples | Banner changes at the configured cutoff | Pass |
| Ablation equivalence | Identical vectors are detected and distinct vectors are kept separate | Pass |
| Majority above and below | The imbalance note appears only for higher baseline accuracy | Pass |
| Missing auxiliary data | Empty reviewer, position-bias and undersized sensitivity analyses are hidden | Pass |
| Multiple datasets and providers | Results opens the latest run and compares eligible IDs within its dataset | Pass |

## Stored-run regression and screenshots

[Before](before.png) · [After](after.png) · [Stored synthetic scoring export](illustration.json) · [Before values](before-values.json)

Both screenshots use the same saved synthetic rows, with no provider requests. The provider field in this illustration is a test identifier. The before image starts at Distributions and the after image starts at the selectors. The original page-only regression matched the full pre-change snapshot. After the Method 1 revision, the regression checks digit-range sums, fusion steps and the unchanged standalone Method 2 results against the original data.

Run `npm.cmd test` and `npm.cmd run build` from the repository root. The separate private 61-conversation regression requires the original scoring export, which was unavailable for this check. See the [guide](../../GUIDE.md#data-and-verification) for its input path.
