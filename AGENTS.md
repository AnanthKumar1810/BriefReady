# BriefReady repository rules

- Never add auth, login walls, or a server database. BriefReady is a zero-login stateless app.
- Never include `approvalState`, `offsets`, `start`, or `end` in any LLM output schema.
- Only four claim categories exist: `Confirmed`, `Unclear`, `Missing`, and `Excluded`.
- Every edit to an approved claim must reset `approvalState` to `needs_reapproval` and `meaningConfirmedByHuman` to `false`.
- Never include `Excluded`, `Unclear`, `Missing`, or unapproved claims in the compiled deliverables checklist.
- Keep UI copy plain English for freelancers. Avoid academic jargon such as "polarity flip" or "semantic inflation".
- Never say "done" without running `npm test` and `npm run build` and pasting the exact pass/fail output.
