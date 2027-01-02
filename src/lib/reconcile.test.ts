import { expect, it } from "vitest";
import { compileOutputs } from "./compiler";
import { acceptDiffProposal, createManualTurn2Diff, rejectDiffProposal } from "./reconcile";
import { verifyReconciliation } from "./reconcile-gate";
import { approveClaim, LlmReconcileSchema, type LlmDiffProposal } from "./schemas";
import { exportSessionJson, importSessionJson, type Session } from "./storage";
import { reviewDetails, verifyExtraction } from "./trust-gate";

function fixture(reply = "Actually skip the gallery", patch: Partial<LlmDiffProposal> = {}) {
  const source = "Gallery. Booking. Custom logo. Payment.";
  const claims = verifyExtraction(source, {
    projectSummary: "",
    questions: [],
    claims: ["Gallery", "Booking", "Custom logo", "Payment"].map((title) => ({
      title,
      id: title,
      detail: title,
      exactQuote: title,
      implementationOpen: false,
      category: "Confirmed",
      impactedTaskIds: [],
    })),
  }).claims.map((c) => approveClaim(c, true));
  claims[2] = { ...claims[2], source: "human", detail: "My own edited logo" };
  const questions = [{ id: "q", question: "Which logo?", reason: "Design", impactedTaskIds: ["Custom logo"] }];
  const raw: LlmDiffProposal = {
    id: "p",
    action: "resolve_claim",
    targetClaimId: "Gallery",
    targetQuestionId: null,
    proposedTitle: "Gallery",
    proposedDetail: "Gallery update",
    proposedCategory: "Confirmed",
    proposedForkOption: null,
    exactQuote: reply,
    rationale: "Client clarified scope",
    ...patch,
  };
  const extraction = { replySummary: "Reply", proposals: [raw] };
  const before = JSON.stringify(claims);
  const { proposals, beforeVerification } = verifyReconciliation(reply, claims, questions, extraction);
  expect(JSON.stringify(claims)).toBe(before);
  const session: Session = {
    version: 1,
    source,
    reply,
    claims,
    questions,
    proposals,
    mode: "manual",
    summary: "",
    audit: [],
    hasDraft: true,
  };
  return { session, p: proposals[0], raw, extraction, beforeVerification };
}
const apply = (s: Session) => acceptDiffProposal(s, "p", true);
const output = (s: Session) => compileOutputs("", s.claims, s.questions);
it.each(["approvalState", "offsets", "flags", "status", "start", "end"])("refuses model field %s", (key) => {
  const { extraction, raw } = fixture();
  expect(LlmReconcileSchema.safeParse({ ...extraction, proposals: [{ ...raw, [key]: 1 }] }).success).toBe(false);
});
it("rejects missing links and duplicate decisions", () => {
  const { raw, extraction } = fixture();
  for (const proposals of [[{ ...raw, targetClaimId: null }], [raw, raw], Array(31).fill(raw)])
    expect(LlmReconcileSchema.safeParse({ ...extraction, proposals }).success).toBe(false);
});
it("blocks invented targets", () => {
  const { session, p, beforeVerification } = fixture("Gallery please", { targetClaimId: "fake" });
  expect(p.flags).toContain("invalid_target");
  expect(p.action).toBe("new_claim");
  expect(beforeVerification.droppedInvalidTargets).toBe(1);
  expect(apply(session)).toBe(session);
});
it("blocks missing evidence", () => {
  const { session, p } = fixture("Gallery please", { exactQuote: "imaginary" });
  expect(p.flags).toContain("unverified_quote");
  expect(p.proposedCategory).toBe("Unclear");
  expect(apply(session)).toBe(session);
});
it.each([
  ["Actually skip the gallery", "Gallery"],
  ["Payment vaddu", "Payment"],
  ["Payment akkarledu", "Payment"],
  ["Payment oddu", "Payment"],
  ["Payment mat add karna", "Payment"],
  ["Payment nahi chahiye abhi, baad mein dekhenge.", "Payment"],
  ["Add Gallery... actually skip that.", "Gallery"],
])("upgrades %s", (text, id) => {
  const { session, p } = fixture(text, { targetClaimId: id, proposedTitle: id });
  expect(p.action).toBe("supersede_or_conflict");
  expect(p.proposedCategory).toBe("Excluded");
  expect(acceptDiffProposal(session, "p", false)).toBe(session);
  const next = apply(session);
  expect(output(session).checklist.markdown).toContain(id);
  expect(output(next).checklist.markdown).not.toContain(id);
  for (const c of session.claims) if (c.id !== id) expect(next.claims.find((x) => x.id === c.id)).toBe(c);
  expect(next.claims.find((x) => x.id === id)?.supersededHistory?.[0].category).toBe("Confirmed");
  expect(next.audit[0].action).toBe("Turn-2 diff accepted");
  expect(apply(next)).toBe(next);
});
it.each([
  "No need to worry, add gallery also",
  "No worries, Gallery",
  "Not a problem, Gallery",
  "Ignore my last message, we do need login.",
])("allows %s", (text) => {
  const { p } = fixture(text);
  expect(p.proposedCategory).toBe("Confirmed");
  expect(p.flags).toEqual([]);
});
it.each(["Login chahiye kya?", "Should we add login", "Maybe skip Gallery"])("keeps %s unclear", (text) =>
  expect(fixture(text).p.proposedCategory).toBe("Unclear"),
);
it("scopes negation and maps repeated Unicode quotes", () => {
  const text = "Payment vaddu, booking kavali. 🌺 “Maps”—now. “Maps”—now.";
  expect(fixture(text, { exactQuote: "booking kavali" }).p.proposedCategory).toBe("Confirmed");
  const { p } = fixture(text, { exactQuote: '"Maps"-now' });
  expect(p.flags).toContain("multiple_quote_matches");
  expect(text.slice(p.offsets!.start, p.offsets!.end)).toBe("“Maps”—now");
});
it("keeps decisions and stale targets isolated", () => {
  const { session } = fixture();
  const next = rejectDiffProposal(session, "p");
  expect(next.questions).toBe(session.questions);
  expect(next.claims).toBe(session.claims);
  expect(next.audit[0].action).toBe("Turn-2 diff rejected");
  session.claims[0].title = "Later manual edit";
  expect(apply(session)).toBe(session);
});
it.each([true, false])("only explicit B exclusion removes follow-up (%s)", (explicit) => {
  const { session } = fixture("Simple request form is fine" + (explicit ? ", skip live calendar" : ""), {
    action: "resolve_fork",
    targetClaimId: "Booking",
    proposedForkOption: "A",
  });
  const next = apply(session);
  expect(output(next).exclusions.markdown).toContain(
    explicit ? "Client-confirmed exclusion" : "Proposed exclusion",
  );
  expect(output(next).questions.items.some((q) => q.question.includes("Option B"))).toBe(!explicit);
  const restored = importSessionJson(exportSessionJson(next), "browser");
  expect(restored.ok && output(restored.session).exclusions.markdown).toEqual(output(next).exclusions.markdown);
});
it("accepts manual new items offline and attaches forks", () => {
  const { session, raw } = fixture("Online shop please", {
    targetClaimId: null,
    action: "new_claim",
    proposedTitle: "Online shop",
  });
  const p = createManualTurn2Diff(session, raw);
  expect(p.source).toBe("manual");
  const added = apply({ ...session, proposals: [p] }).claims.at(-1)!;
  expect(added.originTurn).toBe(2);
  expect(added.implementationForks[0].id).toBe("online-shop");
});
it("drops resolved questions from client copy", () => {
  const { session } = fixture("Use blue logo", {
    targetClaimId: null,
    action: "resolve_question",
    targetQuestionId: "q",
  });
  expect(output(apply(session)).questions.items).toHaveLength(0);
});
it("imports v1 and rechecks both claim and diff evidence", () => {
  const { session } = fixture();
  const legacy = { ...session };
  delete legacy.reply;
  delete legacy.proposals;
  expect(importSessionJson(exportSessionJson(legacy)).ok).toBe(true);
  const saved = JSON.parse(exportSessionJson(apply(session)));
  saved.proposals[0].offsets = { start: 88, end: 93 };
  const restored = importSessionJson(JSON.stringify(saved));
  expect(restored.ok && restored.session.proposals?.[0].offsets?.start).toBe(0);
  saved.reply = "Unrelated content";
  const changed = importSessionJson(JSON.stringify(saved));
  expect(changed.ok && changed.session.claims[0].approvalState).toBe("needs_reapproval");
  expect(changed.ok && changed.session.proposals?.[0].decisionState).toBe("pending");
});
it("keeps the salon booking when the model mistakes declining live calendar for withdrawing booking", () => {
  const { session, p } = fixture("Simple request form is fine, skip live calendar.", {
    targetClaimId: "Booking",
    proposedCategory: "Excluded",
    action: "supersede_or_conflict",
  });
  expect(p).toMatchObject({ action: "resolve_fork", proposedCategory: "Confirmed", proposedForkOption: "A" });
  const out = output(apply(session));
  expect(out.checklist.markdown).toContain("Booking");
  expect(out.exclusions.markdown).toContain("Client-confirmed exclusion");
});
it("rejects stale evidence even if cached status still says verified", () => {
  const { session } = fixture();
  session.reply = "This reply changed";
  expect(apply(session)).toBe(session);
});

it("remaps personal proposal and target IDs and reopens imported reply decisions", () => {
  const {session} = fixture();
  const raw = JSON.parse(exportSessionJson(apply(session)));
  raw.proposals[0].id = "private@example.org";
  raw.proposals[0].targetClaimId = raw.claims[0].id = "9876543210";
  const result = importSessionJson(JSON.stringify(raw));
  if (!result.ok) throw Error(result.error);
  const restored = result.session;
  expect(exportSessionJson(restored)).not.toMatch(/private@example.org|9876543210/);
  expect(restored.proposals?.[0]).toMatchObject({
    targetClaimId:restored.claims[0].id, decisionState:"pending",meaningConfirmedByHuman:false
  });
});

it.each(["confirm-Booking-booking", "confirm-missing-core-budget"])("persists generated answer %s", id => {
  const { session, raw } = fixture("Kim approves the budget of $500.", {
    action:"resolve_question", targetClaimId:null, targetQuestionId:id,
  });
  session.claims[1].implementationForks[0].selectedOption = "A";
  const visible = (s: Session) => compileOutputs("", reviewDetails(s.source,s.claims).claims, s.questions).questions.items.map(q=>q.id);
  expect(visible(session)).toContain(id);
  session.proposals = [createManualTurn2Diff(session, raw)];
  expect(session.proposals[0].flags).not.toContain("invalid_target");
  const accepted = apply(session);
  expect(visible(accepted)).toEqual(visible(session).filter(q=>q!==id));
  const restored = importSessionJson(exportSessionJson(accepted), "browser");
  if (!restored.ok) throw Error(restored.error);
  expect(visible(restored.session)).toEqual(visible(accepted));
  expect(restored.session.proposals?.[0].decisionState).toBe("accepted");
});
