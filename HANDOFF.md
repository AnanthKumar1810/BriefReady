# BriefReady handoff

## Project and architecture

BriefReady is a zero-login Next.js App Router application for solo web freelancers and small studios. It turns one client message into a reviewed brief, deliverables checklist, exclusions, and client questions.

- `src/app/page.tsx` coordinates workspace state, analysis, review, persistence, and outputs.
- `src/app/api/analyze/route.ts` validates consent and request size, applies rate limits, and calls the configured AI provider.
- `src/lib/draft-extraction.ts`, `src/lib/gemini.ts`, and `src/lib/trust-gate.ts` handle provider drafts and deterministic quote, wording, fork, and missing-detail checks.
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
- Removed unused Next.js starter SVGs.

## Decisions and constraints

- No login wall or server database.
- Model output never supplies approval state or source offsets. The Trust Gate computes evidence and flags in code.
- Only approved Confirmed claims enter the compiled checklist. An unquoted manual Confirmed claim may be approved during the current session, then requires review after reload/import.
- The Gemini billing tier is unverified. The UI discloses unpaid-tier privacy terms before consent. Do not claim paid-tier terms or a fixed retention period without verification.
- Vercel reports firewall mitigations active and zero custom rules. Do not claim a custom route-specific WAF limit.
- Evaluation fixtures were authored during Slice 6 with Codex assistance before Slice 9 hardening. They are regression evidence, not independent blind validation.
- The recorded live Gemini evaluation and Newman results predate the latest local fixes. The updated interface was locally replayed with the archived Gemini response. No new production deployment is implied by local tests.
- Do not claim measured freelancer time savings, general AI accuracy, or guaranteed prompt-injection blocking.

## Test results

Latest local command:

```sh
npx tsc --noEmit && npm run lint && npm test && npm run eval && npm run build
```

- TypeScript: passed.
- ESLint: passed.
- Vitest: 139 tests across 10 files passed.
- Offline evaluation: 30/30 cases scored, 0 unscored failures.
- Slice 9 regression probes: 6/6 passed.
- Next production build: compiled successfully and generated all six static pages.

Chromium checks on the local production build verified sample highlights, Option A wording, approval edit readiness changing from 6/10 to 5/10, checklist invalidation, session import re-verification, print, clipboard, reset, and zero console/page errors. Ranked AI questions and task links persisted through autosave, export, refresh, and re-import. The comparison view replayed the archived Gemini response at a 390px viewport.

See `/workspace/BriefReady-verification.txt` and `/workspace/polish/test-browser.txt` in the current workspace for exact local logs. These workspace logs are not tracked unless separately added.

## Pending tasks

- Re-run Gate 4 against the newly deployed production revision, including one consented real Gemini request and all four Postman requests.
- Confirm deployment health and that the production version matches the pushed commit.
- Confirm Gemini quota and spending alerts with the project owner.
- Verify the final PDF's public Google Drive link while signed out and submit the hackathon form.
- Native mobile Safari and independently authored blind evaluation remain unverified.
- Existing manual approval behavior for claims without a source quote remains a known limitation.

## Local setup

Use Node.js 24 and npm. Follow the README two-minute setup. Manual Mode works with both provider keys blank. Run `npm test` and `npm run build` before reporting the project as verified.
