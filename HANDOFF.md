# BriefReady handoff

**Local verification based on `9a51cfa`** — 244/244 tests across 14 files, including 19 additional regression cases. TypeScript, lint, the production build, 12/12 Chromium smoke checks and the local production audit passed. Offline evaluation scored 30/30 cases. Replay scored 20/20 archived responses with 7/7 date conflicts detected and 0/21 exclusion leaks. No new live provider run or deployment was performed.

Meeting dates no longer count as deadlines, and a review milestone can coexist with a clear launch date. Approval must apply to the budget, and competing amounts require clarification. Withdrawn, tentative and conflicting scope is held for review. A reviewer can link a reply to a generated client question and the accepted answer survives a browser reload.

## Historical audit release

Application revision [62629aa](https://github.com/AnanthKumar1810/BriefReady/commit/62629aa) added 27 regression tests. [GitHub Actions](https://github.com/AnanthKumar1810/BriefReady/actions/runs/53231482141) passed. Subsequent documentation commits do not change the application.

- Approval, compilation, reconciliation and browser restore share the evidence policy. External files reset approvals, remap identifiers and reopen reply decisions.
- Questions, asset handoffs and partial budget or revision answers no longer complete the corresponding readiness checks. Missing cards generate questions. Unselected options appear in client outputs.
- Storage events and checks before writes protect newer projects and wiped drafts. Repeated analysis is blocked after success. Draft additions and encoded requests are checked against storage and API limits.
- The previous release reported that the Vercel Firewall rule “BriefReady AI requests” covered POST /api/analyze and POST /api/reconcile with a fixed window of 15 requests per IP per 600 seconds. The in-process limiter remains separate. Dashboard status was not rechecked for this local revision.

## Project and architecture

BriefReady is a zero-login Next.js App Router application for solo web freelancers and small studios. It turns an initial message and an optional client reply into a reviewed brief, deliverables checklist, exclusions, and client questions.

- `src/app/page.tsx` coordinates workspace state, analysis, review, persistence, and outputs.
- `src/app/api/analyze/route.ts` validates consent and request size, applies rate limits, and calls the configured AI provider.
- `src/lib/draft-extraction.ts`, `src/lib/gemini.ts`, and `src/lib/trust-gate.ts` handle provider drafts and deterministic quote, wording, fork, and missing-detail checks.
- `src/components/ReconcilePanel.tsx` previews the masked reply and shows pending changes. `src/app/api/reconcile/route.ts` and `src/lib/reply-provider.ts` send a masked reply and compact scope to Gemini after consent.
- `src/lib/reconcile-gate.ts` checks target IDs, quote offsets, withdrawals and ambiguous wording. `src/lib/reconcile.ts` applies individual decisions. Both paths reuse the original rules and compiler.
- `src/components/` contains the input, claims, review, outputs, comparison, and session controls.
- `src/lib/storage.ts` validates local and imported sessions and recomputes evidence on restore. Browser storage is local to the device.
- `src/lib/compiler.ts` builds outputs from approved Confirmed claims.
- `docs/architecture.dot` and `docs/architecture.png` show the data flow.

Production uses Google Gemini `gemini-3.1-flash-lite`. OpenAI `gpt-5.4-mini` remains an optional server configuration. No database or account is used.

## Completed features

- Manual Mode without provider credentials, plus three sample projects.
- PII preview and explicit consent before AI requests.
- Quote evidence review, wording warnings, four implementation forks, and five missing-detail dimensions.
- Human approval, edit invalidation, and readiness blockers.
- Before & After Verification from the same AI run.
- Client brief, checklist, exclusions, questions, copy, and print.
- Versioned local autosave, JSON export/import with re-verification, audit ledger, and wipe controls.
- Privacy and release documentation updated for the Gemini provider switch and unverified Gemini billing tier.
- Comparison labels distinguish claims without a source quote from supplied quotes that do not match.
- Storage serialization removes derived AI question ranking fields so ranked questions persist and export correctly.
- Matching sample replies and offline manual updates for missing items, fork choices, withdrawals, additions and question answers. The original message and the masked reply each have their own evidence coordinates.
- Cancel & Tag Manually aborts in-flight requests. Reset, wipe and source changes clear reply state. Late responses cannot restore a previous project.
- `GET /api/health` reports status, configured mode, model, package version and revision when the hosting environment supplies it. It makes no provider calls. API responses use `no-store`.
- GitHub Actions runs a clean install, route type generation, typecheck, lint, tests, offline evaluation and build on pushes and pull requests.

## Decisions and constraints

- No login wall or server database. Per-instance rate limits cover both POST routes. Each request is limited to 32 KiB and each provider call to 25 seconds.
- Gemini rejected a response schema with every string bound attached. The generation schema keeps the closed object shape and enums. Zod still enforces every length, unique ID and target rule before verification.
- Acceptance checks current evidence and the original target snapshot. A changed target requires a fresh proposal. The first accepted change locks the reply to keep its offsets valid. Start a new session for a different reply.
- An explicit choice of A and rejection of B needs matching wording in the same quote. Choosing A alone leaves a proposed exclusion and a client question. Multiple forks on one item require manual review in the scope editor.
- Version 1 files remain readable. Restore recomputes evidence and demotes unmatched approvals. A user-editable file cannot authenticate who approved the work.
- Model output never supplies approval state or source offsets. The Trust Gate computes evidence and flags in code.
- Only approved Confirmed claims enter the compiled checklist. A manual Confirmed claim needs a verified quote before approval.
- The Gemini billing tier is unverified. The UI discloses unpaid-tier privacy terms before consent. Do not claim paid-tier terms or a fixed retention period without verification.
- Evaluation fixtures were authored during Slice 6 with Codex assistance before Slice 9 hardening. They are regression evidence, not independent blind validation.
- Do not claim measured freelancer time savings, general AI accuracy, or guaranteed prompt-injection blocking.

## Historical test results for 62629aa

The local production build passed the following checks with Node 24.22.3.

- `npx tsc --noEmit` and `npm run lint` exited 0.
- `npm test` passed 225 tests in 14 files.
- `npm run eval` scored 30/30 offline cases with zero unscored. All six Slice 9 cases and four synthetic instruction overrides passed. The separate offline reply probe preserved unrelated claims in 6/6, caught 3/3 withdrawals, matched 6/6 quote slices and left state unchanged before acceptance in 6/6.
- `npm run build` compiled and generated 7/7 pages. All three API routes are dynamic.
- `npm run test:smoke` passed 12/12 Chromium checks at 390 px and 1440 px. Turn 1 uses intercepted provider fixtures. The reply check accepted a manual salon withdrawal, reloaded the decision and reset the workspace.
- `npm run start` served the home page and health check with 200. The six POST examples from the collection returned 200, 400, 400 for each endpoint. Live Gemini returned three pending claims and one pending proposal. All checked responses had `Cache-Control: no-store`. The local server was stopped.

The live checks used sample data. They do not measure live reply accuracy across the evaluation suite. The PDF distinguishes the archived live evaluation from the later offline replay. Vitest warns about a future Vite config loader change. Current tests pass with the installed loader.

## Historical production verification for 62629aa

On 2 January 2027, [production health](https://briefready-ten-teal.vercel.app/api/health) returned the full application SHA for 62629aa and Gemini mode. The Vercel Git import returned git_info_fail. Deployment from the same committed application files succeeded on the existing project.

- Newman passed all seven assertions. Health and the two valid AI requests returned 200. Both routes rejected missing consent and empty input with 400.
- In a fresh Chromium session, the salon Gallery page stayed on the checklist until acceptance, then moved to Out of Scope. The live Gemini reply comparison produced six pending proposals. Reset cleared both turns.
- At 390 px, the mixed-language request sent a masked phone number. All four draft claims were pending and all four quote highlights matched. Payment stayed outside confirmed scope. Repeat analysis was blocked. Manual exclusion, five unanswered questions and two-tab wipe checks passed.

## Pending tasks

- Confirm Gemini quota and spending alerts with the project owner.
- Verify the final PDF's public Google Drive link while signed out and submit the hackathon form.
- Native mobile Safari and independently authored blind evaluation remain unverified.

## Local setup

Use Node.js 24 and npm. Follow the README two-minute setup. Manual Mode works with both provider keys blank. Run `npm test` and `npm run build` before reporting the project as verified.
