# BriefReady

BriefReady turns a pasted freelance client message into a reviewed project brief, deliverables checklist, list of exclusions, and client questions. You can draft claims by hand in the browser or opt in to send a redaction preview to Gemini or OpenAI. The app checks draft quotes against the source, flags wording that needs review, and asks you to approve claims before they reach the brief. **Zero login.** Manual Mode needs no API key, account, or database.

**Live Demo URL:** `YOUR_PUBLIC_BRIEFREADY_URL` (replace with the submission deployment URL).

## Run locally

**Prerequisites:** Git, Node.js 24 LTS with npm, and a modern browser. The judge walkthrough works without any AI credentials.

If the project is already open in your workspace, start at `npm install`. If you already have a local environment file, keep it instead of copying over it.

```sh
git clone https://github.com/AnanthKumar1810/BriefReady.git BriefReady
cd BriefReady
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Leave `OPENAI_API_KEY` blank and full Manual Mode still works. The template selects Gemini, so also leave `GEMINI_API_KEY` blank for a key-free run.

### Judge walkthrough once the server starts

1. Click **Salon website** under **Try a sample**.
2. Click **Add Claim**. Enter `Online booking` as the title, keep **Confirmed**, and set **Exact quote** to `customers should book online`. Click **Save claim**, then click the quote to highlight it in the client message.
3. Choose **Option A** if you want to include the booking request option. Check **I verified the quote matches this requirement**, then click **Approve**. Open **Deliverables Checklist** under **Ready to share** and click **Copy**.
4. Click **Edit**, change the title, and save. The claim shows **Needs Re-Approval** and drops out of the checklist. Click **Reset / New Request**, then **Boutique shop** to start a clean review.

### Optional AI run

For Gemini, set `AI_PROVIDER=gemini` and add `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/app/apikey). For OpenAI, set `AI_PROVIDER=openai` and add `OPENAI_API_KEY` from the [OpenAI API dashboard](https://platform.openai.com/api-keys). The defaults are `gemini-3.1-flash-lite` and `gpt-5.4-mini` respectively. Restart the server, load **Clinic redesign**, review the masked details, check the consent box, and click **Analyze with AI**. Every returned claim starts pending. The workspace keeps the pasted message if AI fails.

Keep keys in `.env.local` or server environment variables, outside Git and out of `NEXT_PUBLIC_` variables. The AI provider receives the consented preview, including anything you chose to leave unmasked. The pattern-based redactor can miss sensitive data. See [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) and [Gemini API terms](https://ai.google.dev/gemini-api/terms) for quotas and data-use rules, especially on the unpaid tier.

## Architecture

```text
Browser: src/app/page.tsx
  src/components/SourcePane.tsx
    +-- src/lib/samples.ts: demo messages
    +-- src/lib/redactor.ts: detect and mask data before opt-in
    |
    +-- AI opt-in: src/components/useDraftAnalysis.ts
    |     |
    |     v
    |   POST src/app/api/analyze/route.ts
    |     +-- src/lib/rate-limit.ts: in-memory request limit
    |     +-- src/lib/draft-extraction.ts: OpenAI SDK or src/lib/gemini.ts
    |     +-- src/lib/schemas.ts: strict model draft schema
    |     +-- src/lib/trust-gate.ts: verify quotes, flag scope, rank questions
    |     |
    |     v
    |   Pending claims and questions (quote positions remapped in browser)
    |
    +-- Manual entry ---------------------------------------+
                                                            v
  src/components/ReviewWorkspace.tsx <-- AI draft or manual claims/questions
    +-- src/components/ClaimCard.tsx: evidence, options, edits, approval
    +-- src/components/QuestionsPanel.tsx: link and rank questions
    +-- src/lib/schemas.ts: approval and re-approval rules
    +-- src/lib/compiler.ts --> src/components/CompiledOutput.tsx
                                brief, checklist, exclusions, client message
```

## Implemented features

| Area | What you can verify |
| --- | --- |
| Input and session | Paste up to 12,000 characters or load Salon, Boutique, or Clinic. Reset clears the workspace. Replacing an analyzed message clears the previous review and aborts an in-flight request. |
| Privacy | The browser previews detected phone numbers, email addresses, UPI IDs, and API keys or tokens. Each match can be masked or left visible. Budget and bank account patterns can be enabled through the redactor's code options. The UI leaves these off and has no toggle for them. |
| Manual review | Add claims and client questions without an API call. Filter claims by **Confirmed**, **Unclear**, **Missing**, or **Excluded**. Select a quote to highlight its exact location in the source. |
| AI drafts and fallback | The opt-in route validates length and structured model output. It applies an eight-second provider timeout and a 15-request, ten-minute in-memory limit per Vercel IP per instance, with a shared bucket when the IP is unavailable. Missing keys, errors, and quota limits leave the pasted text available for manual review. |
| Trust Gate | Exact quote matching first, then case and whitespace normalization. Flags cover missing or unmatched quotes, negation, some Hinglish exclusions, tentative wording, and conflicting date expressions. Drafted **Confirmed** claims with unsupported quotes or exclusion warnings move to **Unclear**. These are rules and source checks, not semantic entailment. |
| Scope options and questions | Choose A or B for booking and online-shop scope. Questions rank by the number of distinct existing claims they affect. |
| Human approval | Model output cannot supply approval state or evidence offsets. Confirmations are explicit, and a substantive edit to an approved claim clears approval and requires re-approval. |
| Outputs | Copy the project brief, checklist, and out-of-scope sections as Markdown, or copy a WhatsApp- or email-ready client message. Only approved **Confirmed** claims enter the brief and checklist. The out-of-scope section lists approved exclusions and unselected Option B upgrades. |
| Verification | Unit and integration tests, an optional Chromium smoke test, a 30-case evaluation suite, live provider evaluation, and offline replay of saved responses. |

## Changes from Round 1 Proposal

The Round 1 proposal document is not in this repository. The entries below record changes that can be verified from the implementation and build history. A complete line-by-line proposal comparison is unavailable.

- **Manual Mode became the default starting point.** AI analysis is an optional, consented step. Missing credentials or provider failures keep the workspace usable.
- **Provider support expanded from OpenAI to Gemini.** Both use the same strict draft schema and Trust Gate. The environment template selects Gemini.
- **The model only drafts.** The app computes quote positions, checks scope, and applies human approval. Edits invalidate prior approval, and the final compiler runs without AI.
- **Privacy controls became specific.** The preview offers per-match masking before submission. Budget and bank-account detection remains a code option, disabled in the UI.
- **A/B options cover booking and online shops.** CMS, client-site auth, and integrations remain roadmap items.
- **Evaluation gained separate offline, live, and replay modes.** The replay fixed two warning-attribution cases and singular/plural exclusion matching while preserving the original live report. The chaos suite added regressions for split emoji, stale project data, and late responses.

## Testing and evaluation

```sh
npm test
npm run build
npm run eval
```

- `npm test` runs the Vitest unit and integration suites, including the chaos cases with a stubbed provider.
- `npm run eval` uses deterministic fixtures for 10 tuning cases and 20 held-out cases in [eval/cases.json](eval/cases.json). It makes no provider calls and does not measure live model performance.
- `npm run eval:live` runs the 20 held-out cases against the configured provider. In Cloud environments that require the configured proxy, use `NODE_USE_ENV_PROXY=1 npm run eval:live`. Both eval commands overwrite `eval/RESULTS.md` and `eval/results.json`, so save the original live files before running either command if you need the historical record.
- `npm run eval -- --replay` reads the saved live results and writes separate replay files without making API calls. `npm run test:smoke` exercises the production build in Chromium after `npm run build`. It uses system Chromium when available. Otherwise, run `npx playwright install chromium` or set `BRIEFREADY_CHROMIUM`.

### Saved live evaluation

[eval/RESULTS.md](eval/RESULTS.md) records **20/20 held-out cases scored, 0 unscored**, with `gemini-3.1-flash-lite`. The original 17 scored records were retained, and only h16, h18, and h20 were retried.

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

**How to read this:** Quote rates count non-empty quotes. The block rate could not be measured because there were no eligible unsupported `Confirmed` drafts. The exclusion metric checks annotated cases and aliases, and the checklist stress test simulates approvals. These results do not establish general scope safety.

**Separate corrected replay:** [eval/RESULTS.replay.md](eval/RESULTS.replay.md) re-scores the same saved responses with the fixes. It finds **1/21 raw exclusion leaks** that the original scorer missed, **0/21 verified leaks**, **19/19 (100.0%) must-flag phrase recall**, and **20/20 (100.0%) edit invalidation**. No new provider calls contributed to those numbers. The [Final Product PDF](output/pdf/BriefReady-Final-Product.pdf) records the original live run.

## Post-hackathon roadmap

1. **Turn-2 client-reply diff reconciliation.** Compare a follow-up message with the approved brief, show added, changed, and withdrawn scope, and send affected claims back for review.
2. **Expanded A-vs-B forks for CMS/Auth/Integrations.** Offer trade-offs for the client's project, with a way to choose scope before approval.
3. **Automated semantic entailment checks for nuanced Hinglish and conditional clauses.** Compare the meaning of a claim with its source and surface ambiguous or conflicting cases for human review.

## AI Tools & Open-Source Libraries Disclosure (MeetAndHack Rules 5, 6, 8)

**Development assistance.** OpenAI Codex assisted with the application code, tests, evaluation fixtures and runner, documentation, PDF preparation, and deployment checks. The project began with the Next.js App Router scaffold. The 30 evaluation requests are constructed test fixtures, with annotated expectations in the repository. The live table reports recorded provider responses rather than AI-generated summary numbers.

**Runtime AI.** BriefReady can call OpenAI via the OpenAI SDK or Google Gemini via its REST API after opt-in. The live report uses Gemini 3.1 Flash-Lite. Provider output is treated as a draft. Quote checks, flags, approval state, checklist generation, and evaluation scoring are app code.

**Tools used to verify and present the work.** Playwright and Chromium ran browser checks. The Vercel CLI deployed the temporary demo. ReportLab generated the Final Product PDF, and Poppler was used to check its rendered output.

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
