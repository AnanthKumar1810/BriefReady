# BriefReady evaluation

Mode: live provider evaluation (gemini, gemini-3.1-flash-lite).
Coverage: 20/20 cases scored. Unscored failures: 0.
The original 17 scored records were retained. Only h16, h18, and h20 were retried.

### Held out (20/20 scored)

| Metric | Raw LLM | BriefReady verified | Target |
| --- | ---: | ---: | ---: |
| Exact quote verification | 69/69 (100.0%) | 69/69 (100.0%) | — |
| Normalized-only quote verification | 0/69 (0.0%) | 0/69 (0.0%) | — |
| Exclusion leaks | 0/21 | 0/21 | 0 |
| Exclusion leaks into compiled checklist (approval stress test) | — | 0/21 | 0 |
| Fork detection recall | — | 9/9 (100.0%) | — |
| Date conflict detection recall | — | 7/7 (100.0%) | — |
| Unverified-Confirmed block rate | N/A (0 eligible) | N/A (0 eligible) | 100% |
| Edit-invalidation integrity | — | 15/15 (100.0%) | 100% |
| Hinglish exclusion recall | — | 4/4 (100.0%) | — |
| Must-flag phrase recall | — | 17/19 (89.5%) | — |

Quote rates count non-empty quotes. Exact and normalized-only are disjoint. Raw quotes are checked against the message; verified quotes must recover the text using the app's source offsets. Missing quotes still count toward the unsupported-Confirmed probe.

Exclusion leaks count distinct annotated exclusions per case, using scope aliases and annotated source phrases to associate claims. This is a deterministic proxy for scope judgment. The checklist stress test simulates approval to detect leaks that pending status could hide.

Fork, conflict, and flag recall use annotated positives. Edit integrity tests one eligible approved claim per scored case and requires it to disappear from the checklist after editing and return only after reapproval. A dash means the raw output does not implement that safeguard.
