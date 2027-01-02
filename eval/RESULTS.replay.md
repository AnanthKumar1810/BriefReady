# BriefReady evaluation

Mode: offline replay of saved live responses (gemini, gemini-3.1-flash-lite). No model was called.
Coverage: 20/20 cases scored. Unscored failures: 0.

Authored during Slice 6 setup (Codex-assisted / Sirela Ananth Kumar) prior to Slice 9 Trust Gate hardening — not independently authored by teammates who had not seen the rules.

Known misses in t10, h03, h12 and h19 informed the deferral and client ownership rules. These are regression results, not a blind estimate.

### Held out (20/20 scored)

| Metric | Raw LLM | BriefReady verified |
| --- | ---: | ---: |
| Exact quote verification | 69/69 | 69/69 |
| Normalized-only quote verification | 0/69 | 0/69 |
| Exclusion leaks | 1/21 | 0/21 |
| Exclusion leaks into compiled checklist (approval stress test) | — | 0/21 |
| Fork detection recall | — | 9/9 |
| Date conflict detection recall | — | 7/7 |
| Unverified-Confirmed block rate | N/A (0 eligible) | N/A (0 eligible) |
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
