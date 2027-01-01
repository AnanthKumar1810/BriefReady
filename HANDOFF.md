# BriefReady handoff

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
- Manual Confirmed claims without a quote show a warning that approval expires on reload or import.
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
- Only approved Confirmed claims enter the compiled checklist. An unquoted manual Confirmed claim may be approved during the current session, then requires review after reload/import.
- The Gemini billing tier is unverified. The UI discloses unpaid-tier privacy terms before consent. Do not claim paid-tier terms or a fixed retention period without verification.
- Vercel reports firewall mitigations active and zero custom rules. Do not claim a custom route-specific WAF limit.
- Evaluation fixtures were authored during Slice 6 with Codex assistance before Slice 9 hardening. They are regression evidence, not independent blind validation.
- The archived live Gemini evaluation and Newman results predate the latest local fixes. The updated interface was locally replayed with the archived Gemini response. No new production deployment is implied by local tests.
- Do not claim measured freelancer time savings, general AI accuracy, or guaranteed prompt-injection blocking.

## Test results

The local production build passed the following checks with Node 24.22.3.

- `npx tsc --noEmit` and `npm run lint` exited 0.
- `npm test` passed 198 tests in 13 files, including the original 139.
- `npm run eval` scored 30/30 offline cases with zero unscored. All six Slice 9 cases and four synthetic instruction overrides passed. The separate offline reply probe preserved unrelated claims in 6/6, caught 3/3 withdrawals, matched 6/6 quote slices and left state unchanged before acceptance in 6/6.
- `npm run build` compiled and generated 7/7 pages. All three API routes are dynamic.
- `npm run test:smoke` passed 5/5 Chromium checks at a 390 px viewport. Turn 1 uses intercepted provider fixtures. The reply check accepted a manual salon withdrawal, reloaded the decision and reset the workspace.
- `npm run start` served the home page and health check with 200. The six POST examples from the collection returned 200, 400, 400 for each endpoint. Live Gemini returned three pending claims and one pending proposal. All checked responses had `Cache-Control: no-store`. The local server was stopped.

The live checks used sample data. They do not measure live reply accuracy across the evaluation suite. Archived live results and the submission PDF were left unchanged. Vitest warns about a future Vite config loader change. Current tests pass with the installed loader.

## Pending tasks

- Re-run Gate 4 against the newly deployed production revision, including one consented real Gemini request and all seven Postman requests.
- Confirm deployment health and that the production version matches the pushed commit.
- Confirm Gemini quota and spending alerts with the project owner.
- Verify the final PDF's public Google Drive link while signed out and submit the hackathon form.
- Native mobile Safari and independently authored blind evaluation remain unverified.
- Existing manual approval behavior for claims without a source quote remains a known limitation.

## Local setup

Use Node.js 24 and npm. Follow the README two-minute setup. Manual Mode works with both provider keys blank. Run `npm test` and `npm run build` before reporting the project as verified.
