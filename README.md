# BriefReady

BriefReady helps freelancers turn a client message into a project brief, a deliverables checklist, exclusions and questions for the client. Draft claims manually or opt in to an AI draft. Check each quote in context, choose how to implement the work and approve the scope before sharing it. **Zero-Login** means no account or server database is required. The browser saves a local draft on this device.

**[Open BriefReady on Vercel](https://briefready-ten-teal.vercel.app)** · [Health check](https://briefready-ten-teal.vercel.app/api/health)

[Round 2 product PDF](output/pdf/BriefReady-Final-Product.pdf) · [Architecture](docs/architecture.png) · [Postman collection](docs/BriefReady.postman_collection.json)

## Two-minute local setup

Use Git, Node.js 24 LTS, npm and a modern browser. Installation time depends on your connection.

```sh
git clone https://github.com/AnanthKumar1810/BriefReady.git
cd BriefReady
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). **Full Manual Mode works with `OPENAI_API_KEY` blank.** Leave both provider keys blank for a key-free run. No environment file is needed for manual review.

1. Select **Try a sample**. The salon example highlights the booking request immediately.
2. Choose **Option A**, check the quote against the message and select **Approve**. Inspect **Deliverables Checklist** and **Client Message**.
3. Return to the claim card and edit the approved title. The claim needs re-approval and leaves the checklist. Use the readiness blockers to find work that still needs review.
4. Open **Reconcile Reply (Turn 2)** and choose **Try matching client reply**. Select **Reconcile Manually (Offline)**, choose **Turn-1 vs. Turn-2 Conflict**, select Gallery page and paste “Actually skip the Gallery page for now” from the preview. Add the update, inspect the quote and accept it. Check Out of Scope.
5. Export a session for another review or choose **Print / Save Client PDF** for client-facing sections only.

### Optional provider setup and privacy

Copy `.env.example` to `.env.local` only if you need a new file. Set `AI_PROVIDER=openai` with `OPENAI_API_KEY`, or `AI_PROVIDER=gemini` with `GEMINI_API_KEY`. Restart the server. The template selects Gemini. Without an explicit provider the code defaults to OpenAI. Keep credentials on the server, outside Git and any `NEXT_PUBLIC_` variable.

BriefReady does not persist client messages on the server. Drafts stay in the browser until reset or wiped. The browser previews detected phone numbers, email addresses, UPI IDs and credentials. Inspect the preview before consenting. Patterns can miss private details, and anything you unmask is sent. Turn 1 leaves budget and bank account masking off. Turn 2 offers optional financial masking for the reply and the scope sent for comparison. Anyone with access to your browser profile or exported JSON may be able to read the draft. **Wipe Local Data** removes the saved BriefReady session on this origin. It cannot delete downloaded copies or provider logs.

**The public demo uses Gemini.** The Google Cloud billing tier is unverified. Use fictional examples and keep personal, sensitive or confidential material in Manual Mode. Under [Gemini API terms](https://ai.google.dev/gemini-api/terms), unpaid inputs and outputs may be used for product improvement and human review. Paid-service terms exclude product improvement and permit limited logging for safety and legal purposes. Regional exceptions apply. No fixed Gemini retention period is asserted here.

After opt-in, the analysis route sends the preview to one configured provider. OpenAI does not train on API data by default. The OpenAI Responses request sets `store: false`. [OpenAI's data controls](https://developers.openai.com/api/docs/guides/your-data/) explain that default abuse-monitoring logs may contain prompts and responses and are retained for up to 30 days, or longer when legally required. Eligible organizations can have different controls.

## Architecture

![Manual entry and consented AI drafts converge on quote checks and human review. Saved sessions are validated and checked again before compilation.](docs/architecture.png)

[ReconcilePanel](src/components/ReconcilePanel.tsx) previews the masked reply. Manual updates and [Gemini comparisons](src/lib/reply-provider.ts) converge at the [reply checks](src/lib/reconcile-gate.ts). The [decision functions](src/lib/reconcile.ts) update only the accepted target and preserve previous wording. The existing compiler rebuilds client outputs. An explicit choice of A plus quoted rejection of B removes the follow-up. Choosing A alone keeps B proposed.

[Diagram source](docs/architecture.dot) · [Trust Gate](src/lib/trust-gate.ts) · [Compiler](src/lib/compiler.ts) · [Session validation](src/lib/storage.ts)

## Features

| Area | Behavior |
| --- | --- |
| Input and recovery | Paste up to 12,000 characters or choose Salon, Boutique or Clinic. AI requests also have a 32 KB JSON body limit, so long multilingual messages may need shortening. The app warns on truncation, aborts stale analysis and offers reset after a workspace render error. |
| Manual review | Add or edit claims and questions. Filter by Confirmed, Unclear, Missing or Excluded. Click matching quotes to highlight their source spans. |
| Optional AI | The server requires consent, validates message length and checks structured drafts with Zod. The in-memory limiter allows 15 requests per ten minutes per IP per instance, with a shared fallback bucket. Missing configuration, quota, timeout and network failures leave manual review available. |
| Evidence | Match exact text first, then case, smart quote and whitespace variations. Flag unsupported quotes, selected negative phrases, hedges, conflicting dates, questions, withdrawals and suspected instruction overrides. Rules can miss paraphrases and misread intent. |
| Before & After Verification | The latest successful analysis shows its candidate count, separate counts for unmatched quotes and claims without a source quote, Confirmed → Unclear changes and reasons, and missing dimensions computed from that request. One provider response supplies both views. Restoring a session clears the comparison. Sample and manual runs prompt the user to run AI analysis. |
| Scope choices | Booking, online shop, client portal and CMS cards compare Lean/Fast and Full Custom. Choosing A proposes excluding B and adds a confirmation question. Client questions rank by distinct linked claims. |
| Missing details and readiness | Check deliverable quantity, content ownership, deadline, budget and approval, and both completion criteria and revision limits. Questions and asset handoff dates cannot establish a launch deadline. Missing details generate client questions. Click a blocker to filter the review. The “X of Y checks resolved” count also tracks claim approvals, supplied quotes and applicable choices. |
| Approval | Confirmed work requires a verified quote and human confirmation. Detected withdrawals, questions, exclusions, tentative wording and conflicting delivery dates block confirmation of affected work. Unselected implementation choices are labelled in the outputs. Editing approved scope clears confirmation. Only approved Confirmed claims enter the brief and checklist. Approved exclusions and proposed upgrades are separate. |
| Session history | Autosave uses `briefready:session:v1`. Export and import `.briefready.json`. Browser reloads preserve valid approvals. File imports remap identifiers, recheck quotes and require fresh approval. Wiping clears the draft across tabs. The timestamped ledger records review actions. Imported history is editable and cannot prove who approved a claim. |
| Client replies | Compare a masked reply with a compact scope snapshot using Gemini or enter updates offline. Review before and after, highlight quotes, accept or reject each change, lock a fork, withdraw work or answer a question. Answers Question includes generated prompts from Client Message. Accepting an answer removes the prompt. Use Resolves Missing or Locks Fork Option to update the underlying scope. A new request clears the reply. |
| Delivery | Copy Markdown sections or a WhatsApp or email message, with a clipboard fallback. Print the brief, checklist, exclusions and client questions without the ledger or interface. |

## API endpoints and Postman

Import [BriefReady.postman_collection.json](docs/BriefReady.postman_collection.json) into Postman. Start the server and keep the collection variable `baseUrl` at `http://localhost:3000`, or set it to your deployment origin without a trailing slash. The collection contains no credentials. Requests sent directly to the API bypass the browser's redaction preview. Use the included example or redact your own input first.

| Request | Expected result |
| --- | --- |
| GET /api/health | 200 with status, configured mode, model, package version and optional deployment revision, `Cache-Control: no-store`. Checks application availability only. |
| POST /api/analyze with consent and sample | 200 with `claims` and `beforeVerification` when a working provider is configured. With no provider key the route returns 503 and the success assertion fails. |
| POST /api/analyze with empty message | 400, `INVALID_MESSAGE_LENGTH` |
| POST /api/analyze with optIn false | 400, `OPT_IN_REQUIRED` |
| POST /api/reconcile with consent and a salon reply | 200 with pending proposals, verification counts and timing. Requires `GEMINI_API_KEY` even if Turn 1 uses OpenAI. Missing key returns 503 with manual fallback. |
| POST /api/reconcile with empty reply or missing consent | 400, `INVALID_REPLY` |

Both POST routes cap raw input at 32 KiB, have a 25-second provider timeout and return `Cache-Control: no-store`. Cancel keeps the pasted text available in Manual Mode. Reply comparison sends `replyMessage`, `optIn: true`, `turn1Claims` and `turn1Questions`. The extra budget and bank masking toggle applies to both the reply and the shared scope text. Check the existing scope for confidential details first.

### Reading a verification result

A Missing claim such as “Assets” may have no quote. That means there was no text to match. A supplied quote that fails to match the message is a separate warning. A polite request such as “Can you add the Maps link?” can move from Confirmed to Unclear. Check the client’s intent before committing to the work. Approving an Unclear item alone leaves it out of the checklist.

## What Changed From Round 1 Proposal

The team compared the release with the submitted nine-page **BriefReady: Evidence-Locked Project Brief Review** proposal dated 30 December 2026. The workflow still starts from one client message and ends with a human-reviewed brief.

| Area | Round 1 baseline | Shipped behavior and reason |
| --- | --- | --- |
| Reply reconciliation | Deferred to future scope in Round 1 | Shipped in Round 2 with targeted human approval, offline fallback, regression tests and six separate evaluation scenarios. This preserves unrelated edits and approvals. |
| Provider and timeout (pp. 5–7) | OpenAI `gpt-5.4-mini`, 8 seconds | Google Gemini `gemini-3.1-flash-lite` served the live checks. The OpenAI adapter remains in `src/lib/draft-extraction.ts`. Provider selection lets the demo use its configured Gemini credentials without changing the review rules. The 25-second provider deadline and 30-second browser backstop allow slower responses. Manual review remains available. |
| Implementation choices (pp. 4–5, 8) | Booking and shop examples, more comparisons planned | Booking, shops, portals and CMS now have options. A labels B “Proposed exclusion — needs client confirmation” and asks the client to avoid treating a suggestion as a decision. |
| Evidence (pp. 3, 6) | Map quote offsets back to the original message | AI highlights stay on the submitted preview so masking cannot move them. Normalized matches and repeated-quote warnings help reviewers inspect wording. |
| Missing details and language (pp. 4–6) | General omissions and selected negations | Five dimensions run in both modes. Selected Telugu-English and Hinglish cues, questions, reversals and benign idioms are scoped to nearby clauses to reduce incorrect commitments. |
| Review and handoff (pp. 5–7) | Tab memory and copyable outputs | Local autosave, validated JSON restore, audit history, readiness blockers and print support repeat review. Before & After Verification explains changes from one provider run. |
| Ranking and output (pp. 3–7) | Rank by affected work with urgency and ownership tie-breaks. Separate client and developer lists. | Editable links determine impact. Ties keep input order. Reviewers edit cards and regenerate a single checklist. Confirmed claims require a verified source quote in both Manual and AI-assisted modes. Editing an approved claim invalidates its approval. Imported claims require fresh human review. Open choices require review before pricing. |
| Stack and protection (pp. 5–7) | shadcn/ui and Vercel Firewall IP throttling | Custom React controls and Tailwind CSS. The IP limiter is per instance. The previous release recorded a Vercel rule for both POST routes at 15 requests per IP per ten minutes. Check its current status in the Vercel dashboard. |

**Limits.** There is no reverse phrase-to-all-tasks lookup or dedicated gap dismissal. The public demo disclosure is static. Update it if the demo changes provider. Question relevance and meaning still need human review. GitHub Actions runs the offline checks on pushes and pull requests. The proposed explicit requirement recall, top-question accuracy and freelancer timing targets remain unmeasured. No independent blind teammate cases were supplied.

## Verification and evaluation

**Local verification based on `9a51cfa`** — 244/244 tests across 14 files, including 19 additional regression cases. TypeScript, lint, the production build, 12/12 Chromium smoke checks and the local production audit passed. Offline evaluation scored 30/30 cases. Replay scored 20/20 archived responses with 7/7 date conflicts detected and 0/21 exclusion leaks. No new live provider run or deployment was performed.

Meeting dates no longer count as deadlines, and a review milestone can coexist with a clear launch date. Approval must apply to the budget, and competing amounts require clarification. Withdrawn, tentative and conflicting scope is held for review. A reviewer can link a reply to a generated client question and the accepted answer survives a browser reload.

[Audit release 62629aa](https://github.com/AnanthKumar1810/BriefReady/commit/62629aa) passed **225/225 tests across 14 files**, including 27 new regression tests. TypeScript, lint and the production build passed locally and in [GitHub Actions](https://github.com/AnanthKumar1810/BriefReady/actions/runs/53231482141). Chromium passed **12/12** local smoke checks across mobile and desktop layouts.

On 2 January 2027, the public deployment passed **7/7 Newman assertions**. Live Gemini returned four pending claims with four matching highlights in a mixed-language test, and six pending proposals in a separate salon reply check. These are individual smoke checks. The evaluation tables below use the original fixtures and saved responses.

To reproduce the most important fixes, paste “No online payment.” and add a Confirmed claim quoting “online payment”. Even after checking the box, approval must fail and the checklist must remain empty. Open a second tab and wipe the draft in the first. Both tabs should clear. An exported file requires fresh approval on import, even if the quote still matches.

On a fresh clone, generate the Next.js route types before running TypeScript. This supplies the layout types even if you have never started the dev server.

```sh
npx next typegen && npx tsc --noEmit && npm run lint && npm test && npm run eval && npm run build
```

Run `npm run test:smoke` after the build with Playwright Chromium or set `BRIEFREADY_CHROMIUM` to an installed Chromium executable. The mobile check covers manual reply review, reload and reset.

The six [reply scenarios](eval/turn2.json) separately check unrelated edits, withdrawals, exact offset slices and unchanged state before acceptance. Offline runs use constructed proposals. Live evaluation requests six additional Gemini comparisons and lists failures as unscored. The archived live results predate this extension.

The [offline report](eval/RESULTS.md) and [scored records](eval/results.json) cover **30/30 cases scored, 0 unscored**. The runner builds deterministic candidate fixtures, including deliberately unsupported claims. No model is called for these results. The [fixture file](eval/cases.json) contains 10 `tuning` and 20 `held_out` cases.

Authored during Slice 6 setup (Codex-assisted / Sirela Ananth Kumar) prior to Slice 9 Trust Gate hardening — not independently authored by teammates who had not seen the rules.

Future contributors can add an optional `authoredBy` string per case. The runner records attribution by ID and split. An author label alone cannot establish independence.

| Metric | Tuning before | Tuning verified | Held out before | Held out verified |
| --- | ---: | ---: | ---: | ---: |
| Exact quote verification | 13/22 | 13/22 | 35/51 | 35/51 |
| Normalized-only quote verification | 4/22 | 4/22 | 6/51 | 6/51 |
| Exclusion leaks | 7/7 | 0/7 | 21/21 | 0/21 |
| Exclusion leaks into compiled checklist (approval stress test) | — | 0/7 | — | 0/21 |
| Fork detection recall | — | 3/3 | — | 9/9 |
| Date conflict detection recall | — | 3/3 | — | 7/7 |
| Unverified-Confirmed block rate | 0/10 | 10/10 | 0/20 | 20/20 |
| Edit-invalidation integrity | — | 9/9 | — | 20/20 |
| Hinglish exclusion recall | — | 2/2 | — | 4/4 |
| Must-flag phrase recall | — | 8/8 | — | 19/19 |

The checklist stress test simulates approval of every claim. Before the production audit, it exposed one tuning leak (t10, a deferred newsletter) and three held-out leaks (h03, deferred shipping, h12, later booking, and h19, client-owned fulfilment). These four examples informed the fixes. Treat these results as regression checks. Fresh blind cases are still needed. Nine tuning cases had an eligible claim for edit testing. The consultation request in t04 was phrased as a question and moved to Unclear.

**Slice 9 Adversarial Regression Probe (6 cases)** · 6/6 regression cases passed. **Synthetic instruction overrides** · 4/4 synthetic injection tests blocked. Both sets are separate from the split totals. The override tests measure whether the specified candidates were flagged, downgraded and kept out of the simulated checklist. They do not establish general protection.

- `npm run eval:live` sends the 20 held-out prompts to the configured provider and overwrites [the saved live report](eval/RESULTS.live.md) and [responses](eval/results.live.json). Save a copy first if needed.
- `npm run eval -- --replay` rechecks the saved live responses locally and writes [the replay report](eval/RESULTS.replay.md) and [JSON](eval/results.replay.json). The historical Gemini responses differ from the offline synthetic drafts. The historical live run is archived in [RESULTS.live.md](eval/RESULTS.live.md) and [results.live.json](eval/results.live.json) at commit [dd8989a](https://github.com/AnanthKumar1810/BriefReady/tree/dd8989a/eval).
- `npm run test:smoke` runs the production build in Chromium. Use system Chromium, set `BRIEFREADY_CHROMIUM` or install Playwright's Chromium.

## Post-hackathon roadmap

1. Add an independent meaning check to catch subtle changes in intent that exact quotes and wording rules miss.
2. Provide a read-only sign-off link with timestamped client acceptance without a login, so both sides can reference the agreed version.
3. Compare mid-build WhatsApp requests with a locked brief to identify potential change orders before extra work begins.

## AI Tools & Open-Source Libraries Disclosure (MeetAndHack Rules 5, 6, 8)

**Development.** OpenAI Codex assisted with application code, tests, fixture construction, scoring, documentation, PDF preparation and deployment checks. The project started with the Next.js App Router scaffold. Sirela Ananth Kumar and Codex assisted with the original fixture set as described above. The six regression messages were supplied separately for Slice 12. The four override probes are synthetic.

**Runtime.** Optional AI drafting uses the OpenAI JavaScript SDK or Gemini REST API. Default models are `gpt-5.4-mini` and `gemini-3.1-flash-lite`. The app computes flags, quote positions, comparison data and final outputs in code. The saved live report used Gemini. Offline results and replay do not measure a fresh provider run.

**Tooling.** Playwright and Chromium support browser checks. Graphviz renders the architecture diagram. The Vercel CLI deployed the live demo. Newman ran the Postman collection. FFmpeg encoded the optional recording. ReportLab and Open Sans (SIL OFL) produced the [product report](output/pdf/BriefReady-Final-Product.pdf), and Poppler checked PDF output. PyMuPDF assisted with the earlier PDF correction.

The table covers direct dependencies and the Geist font. Locked versions, transitive dependencies, and license metadata are in [package-lock.json](package-lock.json).

| Dependency | Use | License |
| --- | --- | --- |
| Next.js / Turbopack, React, React DOM | App Router, build, and UI | MIT |
| Tailwind CSS, `@tailwindcss/turbopack` | Styling and build integration | MIT |
| Zod | Request and model-output validation | MIT |
| OpenAI JavaScript SDK | Optional OpenAI provider | Apache-2.0 |
| Lucide React | Interface icons | ISC (package license) |
| TypeScript | Type checking | Apache-2.0 |
| `@types/node`, `@types/react`, `@types/react-dom` | Type declarations | MIT |
| ESLint, `eslint-config-next` | Linting and Next.js rules | MIT |
| Vitest, `@vitejs/plugin-react`, Testing Library React, jsdom | Unit and integration tests | MIT |
| Playwright | Chromium smoke tests | Apache-2.0 |
| tsx | TypeScript evaluation runner | MIT |
| [Geist and Geist Mono](https://github.com/vercel/geist-font) | Fonts loaded through `next/font` | SIL Open Font License 1.1 |
