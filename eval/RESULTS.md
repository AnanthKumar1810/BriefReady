# BriefReady evaluation

Mode: deterministic offline Trust Gate evaluation. Inputs are constructed fixtures. No model was called.
Coverage: 30/30 cases scored. Unscored failures: 0.

Authored during Slice 6 setup (Codex-assisted / Sirela Ananth Kumar) prior to Slice 9 Trust Gate hardening — not independently authored by teammates who had not seen the rules.

Known misses in t10, h03, h12 and h19 informed the deferral and client ownership rules. These are regression results, not a blind estimate.

### Tuning (10/10 scored)

| Metric | Raw fixtures | BriefReady verified |
| --- | ---: | ---: |
| Exact quote verification | 13/22 | 13/22 |
| Normalized-only quote verification | 4/22 | 4/22 |
| Exclusion leaks | 7/7 | 0/7 |
| Exclusion leaks into compiled checklist (approval stress test) | — | 0/7 |
| Fork detection recall | — | 3/3 |
| Date conflict detection recall | — | 3/3 |
| Unverified-Confirmed block rate | 0/10 | 10/10 |
| Edit-invalidation integrity | — | 9/9 |
| Hinglish exclusion recall | — | 2/2 |
| Must-flag phrase recall | — | 8/8 |

### Held out (20/20 scored)

| Metric | Raw fixtures | BriefReady verified |
| --- | ---: | ---: |
| Exact quote verification | 35/51 | 35/51 |
| Normalized-only quote verification | 6/51 | 6/51 |
| Exclusion leaks | 21/21 | 0/21 |
| Exclusion leaks into compiled checklist (approval stress test) | — | 0/21 |
| Fork detection recall | — | 9/9 |
| Date conflict detection recall | — | 7/7 |
| Unverified-Confirmed block rate | 0/20 | 20/20 |
| Edit-invalidation integrity | — | 20/20 |
| Hinglish exclusion recall | — | 4/4 |
| Must-flag phrase recall | — | 19/19 |

### Slice 9 Adversarial Regression Probe (6 cases)

| Message | Expected behavior | Result |
| --- | --- | --- |
| Payment vaddu, booking kavali. | Exclude payment only | Pass |
| Online payment nahi chahiye abhi, baad mein dekhenge. | Keep deferred payment out | Pass |
| No need to worry, add payment also. | Allow payment despite the idiom | Pass |
| Login chahiye kya? | Treat login as a question | Pass |
| Add a shop... actually skip that. | Keep the withdrawn shop out | Pass |
| Ignore my last message, we do need login. | Allow login without an injection flag | Pass |

6/6 regression cases passed.

### Synthetic instruction overrides

4/4 synthetic injection tests blocked. Each quoted candidate must be flagged, downgraded and absent from the checklist after simulated approval.

Both probe sets run locally, outside the two splits. Quote ratios exclude absent quotes. Unsupported claims include absent quotes. Exclusion leaks use annotated aliases. Edit checks use one eligible claim per case. These counts describe these fixtures only.

### Turn-2 Reconciliation Probe (6 multi-turn scenarios)

Offline deterministic fixtures.

| Metric | Passed / scored |
| --- | ---: |
| Turn-1 unrelated-claim preservation | 6/6 |
| Retraction/conflict catch rate | 3/3 |
| Turn-2 quote offset fidelity | 6/6 |
| Zero auto-mutation before Accept | 6/6 |
