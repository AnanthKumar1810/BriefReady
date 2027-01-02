import { verifyReconciliation, explicitForkExclusion } from "./reconcile-gate";
import { approvalWarnings, LlmDiffProposalSchema, DiffFields, ClaimCategorySchema, type VerifiedDiffProposal } from "./schemas";
import { z } from "zod";
import { LlmCandidateClaimSchema, LlmCandidateQuestionSchema, type VerifiedClaim } from "./schemas";
import { detectAndRedactPii } from "./redactor";
import {
  findQuoteOffsets,
  reviewDetails, withConfirmations,
  detectImplementationFork,
  inspectClaimEvidence,
} from "./trust-gate";

export const sessionKey = "briefready:session:v1";
export const maxSessionSize = 4_000_000;
const actions = z.enum([
  "Turn-2 diff accepted",
  "Turn-2 diff rejected",
  "PII Redacted",
  "AI Draft Verified",
  "Quote Confirmed & Approved",
  "Claim Edited (Approval Expired)",
  "Fork Option Selected",
  "Session Imported & Re-Verified",
  "Manual Claim Added",
  "Approval Requires Review",
]);
const entry = z.strictObject({
  timestamp: z.iso.datetime(),
  action: actions,
  detail: z.string().max(2000),
});
export type AuditEntry = z.infer<typeof entry>;
export function audit(action: AuditEntry["action"], detail = ""): AuditEntry {
  return { timestamp: new Date().toISOString(), action, detail: detail.slice(0, 2000) };
}

const id = z.string().min(1).max(128);
const links = z.array(id).max(500);
const offsets = z.strictObject({ start: z.int().nonnegative(), end: z.int().nonnegative() });
const flags = z.array(z.string().max(80)).max(32);
const choice = z.strictObject({ title: z.string(), detail: z.string() });
const fork = z.strictObject({
  clientExcludedB: z.boolean().optional(),
  id,
  selectedOption: z.enum(["A", "B"]).optional(),
  title: z.string().optional(),
  detail: z.string().optional(),
  options: z.strictObject({ A: choice, B: choice }).optional(),
});
const claimSchema = LlmCandidateClaimSchema.extend({
  originTurn: z.union([z.literal(1), z.literal(2)]).optional(),
  lastUpdatedTurn: z.union([z.literal(1), z.literal(2)]).optional(),
  turn2Quote: z.string().nullable().optional(),
  turn2Offsets: offsets.nullable().optional(),
  supersededHistory: z
    .array(
      z.strictObject({
        turn: z.union([z.literal(1), z.literal(2)]),
        title: z.string(),
        detail: z.string(),
        category: ClaimCategorySchema,
        quote: z.string().nullable(),
      }),
    )
    .optional(),
  id,
  impactedTaskIds: links,
  source: z.enum(["human", "ai"]),
  approvalState: z.enum(["pending", "approved", "needs_reapproval"]),
  meaningConfirmedByHuman: z.boolean().default(false),
  implementationForks: z.array(fork).max(4),
  // Accept cached evidence for validation only. None survives a restore.
  quoteStatus: z.enum(["verified", "unverified", "not_found", "not_applicable"]).optional(),
  quoteOffsets: offsets.nullable().optional(),
  offsets: offsets.nullable().optional(),
  trustFlags: flags.optional(),
  flags: flags.optional(),
  trustEvidence: z.array(z.strictObject({ flag: z.string(), offsets })).optional(),
});
const sessionSchema = z
  .strictObject({
    reply: z.string().max(24000).optional(),
    proposals: z
      .array(
        DiffFields.extend({
          source: z.enum(["manual", "ai"]),
          decisionState: z.enum(["pending", "accepted", "rejected"]),
          meaningConfirmedByHuman: z.boolean(),
          beforeSnapshot: z
            .strictObject({
              title: z.string(),
              detail: z.string(),
              category: ClaimCategorySchema,
              approvalState: z.enum(["approved", "pending", "needs_reapproval"]),
              selectedForkOption: z.enum(["A", "B"]).nullable(),
            })
            .nullable(),
          flags: flags.optional(),
          offsets: offsets.nullable().optional(),
          quoteStatus: z.string().optional(),
        }).refine((p) => LlmDiffProposalSchema.safeParse(DiffFields.strip().parse(p)).success),
      )
      .max(30)
      .optional(),
    version: z.literal(1),
    source: z.string().max(24000),
    summary: z.string(),
    mode: z.enum(["manual", "ai"]),
    hasDraft: z.boolean(),
    claims: z.array(claimSchema).max(250),
    questions: z
      .array(
        LlmCandidateQuestionSchema.extend({
          id,
          impactedTaskIds: links,
          resolvedInTurn2: z.boolean().optional(),
          resolutionQuote: z.string().nullable().optional(),
        }),
      )
      .max(500),
    audit: z.array(entry).max(10000),
  })
  .refine((s) =>
    [s.claims, s.questions, s.proposals ?? []].every(
      (items) => new Set(items.map((item) => item.id)).size === items.length,
    ),
  );

type Stored = z.infer<typeof sessionSchema>;
export type Session = Omit<Stored, "claims" | "proposals"> & {
  claims: VerifiedClaim[];
  proposals?: VerifiedDiffProposal[];
};
export type RestoreResult = { ok: true; session: Session } | { ok: false; error: string };

// Keep only editable fields and option IDs. Rebuild evidence and fork wording locally.
function sanitize(data: Stored): Stored {
  const { redactedText, findings } = detectAndRedactPii(data.source);
  const tokens = new Map(findings.map((item) => [item.original, item.placeholder]));
  function clean(text: string) {
    const result = detectAndRedactPii(text);
    if (!result.findings.length) return text;
    // Keep placeholder numbers consistent for quotes containing a subset of the contacts.
    let output = "";
    let cursor = 0;
    for (const match of result.findings) {
      // A different address must not turn into a matching source placeholder.
      const token = tokens.get(match.original) ?? "[PRIVATE DETAIL REMOVED]";
      output += text.slice(cursor, match.start) + token;
      cursor = match.end;
    }
    return output + text.slice(cursor);
  }
  return {
    version: data.version,
    mode: data.mode,
    hasDraft: data.hasDraft,
    reply: data.reply === undefined ? undefined : detectAndRedactPii(data.reply).redactedText,
    proposals: data.proposals?.map((p) => ({
      ...p,
      proposedTitle: clean(p.proposedTitle),
      proposedDetail: clean(p.proposedDetail),
      rationale: clean(p.rationale),
      exactQuote: p.exactQuote ? clean(p.exactQuote) : null,
      beforeSnapshot: p.beforeSnapshot
        ? { ...p.beforeSnapshot, title: clean(p.beforeSnapshot.title), detail: clean(p.beforeSnapshot.detail) }
        : null,
    })),
    source: redactedText,
    summary: clean(data.summary),
    claims: data.claims.map((c) => ({
      originTurn: c.originTurn,
      lastUpdatedTurn: c.lastUpdatedTurn,
      turn2Quote: c.turn2Quote ? clean(c.turn2Quote) : undefined,
      supersededHistory: c.supersededHistory?.map((h) => ({
        ...h,
        title: clean(h.title),
        detail: clean(h.detail),
        quote: h.quote ? clean(h.quote) : null,
      })),
      id: c.id,
      title: clean(c.title),
      detail: clean(c.detail),
      category: c.category,
      exactQuote: c.exactQuote === null ? null : clean(c.exactQuote),
      impactedTaskIds: c.impactedTaskIds,
      implementationOpen: c.implementationOpen,
      source: c.source,
      approvalState: c.approvalState,
      meaningConfirmedByHuman: c.meaningConfirmedByHuman,
      implementationForks: c.implementationForks.map(({ id, selectedOption }) => ({ id, selectedOption })),
    })),
    // AI questions also carry computed rank, priority and impactCount. Recompute those on review.
    questions: data.questions.map((q) => ({
      resolvedInTurn2: q.resolvedInTurn2,
      resolutionQuote: q.resolutionQuote ? clean(q.resolutionQuote) : undefined,
      id: q.id,
      question: clean(q.question),
      reason: clean(q.reason),
      impactedTaskIds: q.impactedTaskIds,
    })),
    audit: data.audit.map((e) => ({ ...e, detail: clean(e.detail) })),
  };
}

export function exportSessionJson(session: Session) {
  const raw = JSON.stringify(sessionSchema.parse(sanitize(session)));
  if (new Blob([raw]).size > maxSessionSize) throw new Error("This draft is too large to save.");
  return raw;
}

// File IDs are untrusted free text. Rebuild the graph before restoring decisions.
function remapFile(data: Stored) {
  const proposals = new Map(data.proposals?.map((p,i) => [p.id, "diff-" + i]));
  const questions = new Map(data.questions.map((q,i) => [q.id, "question-" + i]));
  const claims = new Map(data.claims.map((c,i) => {
    const reply = c.id.startsWith("reply-") && proposals.get(c.id.slice(6));
    return [c.id, reply ? "reply-" + reply : "task-" + i];
  }));
  const core = /^core-(count|assets|deadline|budget|finish)$/;
  const task = (id:string) => claims.get(id) ?? (core.test(id) ? id : null);
  for (const item of [...data.claims, ...data.questions]) {
    item.impactedTaskIds = [...new Set(item.impactedTaskIds.flatMap(id => task(id) ?? []))];
  }
  for (const c of data.claims) c.id = claims.get(c.id)!;
  for (const q of data.questions) {
    q.id = questions.get(q.id)!;
    delete q.resolvedInTurn2;
    delete q.resolutionQuote;
  }
  for (const p of data.proposals ?? []) {
    p.id = proposals.get(p.id)!;
    if (p.targetClaimId) p.targetClaimId = task(p.targetClaimId) ?? "unknown-task";
    if (p.targetQuestionId) p.targetQuestionId = questions.get(p.targetQuestionId) ?? "unknown-question";
  }
}

export function importSessionJson(raw: string, origin: "file" | "browser" = "file"): RestoreResult {
  try {
    if (new Blob([raw]).size > maxSessionSize) throw new Error();
    const parsed = sessionSchema.parse(JSON.parse(raw));
    const data = sanitize(parsed);
    if (origin === 'file') remapFile(data);
    const history = [...data.audit];
    if (parsed.source !== data.source)
      history.push(audit("PII Redacted", "Private details masked during restore"));
    const claims = data.claims.map((c): VerifiedClaim => {
      const second = c.lastUpdatedTurn === 2;
      const text = second ? (data.reply ?? "") : data.source;
      const evidence = inspectClaimEvidence(c, text);
      const implementationForks = detectImplementationFork(c).map((f) => ({
        ...f,
        selectedOption: c.implementationForks.find((saved) => saved.id === f.id)?.selectedOption,
      }));
      const confirmedB =
        second &&
        evidence.quoteStatus === "verified" &&
        implementationForks.length === 1 &&
        implementationForks[0].selectedOption === "A" &&
        explicitForkExclusion(c.exactQuote ?? "", implementationForks[0].id);
      const claim: VerifiedClaim = {
        ...c,
        ...evidence,
        implementationForks: implementationForks.map((f) => (confirmedB ? { ...f, clientExcludedB: true } : f)),
        ...(second ? { evidenceSource: text, turn2Offsets: evidence.quoteOffsets } : {}),
      };
      if (claim.approvalState !== "approved") return { ...claim, meaningConfirmedByHuman: false };
      const reasons: string[] = [];
      if (second && (c.turn2Quote !== c.exactQuote || evidence.quoteStatus !== "verified"))
        reasons.push("reply evidence changed");
      if (!claim.meaningConfirmedByHuman) reasons.push("human confirmation is missing");
      if (origin === "file") reasons.push("confirm imported wording");
      const warnings = approvalWarnings(claim);
      if (warnings.length) reasons.push("check the source wording (" + warnings.join(", ") + ")");
      if (!reasons.length) return claim;
      history.push(audit("Approval Requires Review", claim.title.slice(0, 150) + " — " + reasons.join(", ")));
      return { ...claim, approvalState: "needs_reapproval", meaningConfirmedByHuman: false };
    });
    history.push(
      audit("Session Imported & Re-Verified", origin === "file" ? "Session file" : "Saved browser draft"),
    );
    const questions = data.questions.map((q) =>
      q.resolvedInTurn2 &&
      (!q.resolutionQuote || findQuoteOffsets(data.reply ?? "", q.resolutionQuote).quoteStatus !== "verified")
        ? { ...q, resolvedInTurn2: false, resolutionQuote: null }
        : q,
    );
    const reviewClaims = reviewDetails(data.source, claims).claims;
    const targets = [...questions, ...withConfirmations(questions, reviewClaims).filter(q => !questions.some(item => item.id === q.id))];
    const proposals = data.proposals?.map((p) => {
      const checked = verifyReconciliation(
        data.reply ?? "",
        reviewClaims,
        targets,
        { replySummary: "Restore", proposals: [p] },
        p.source,
      ).proposals[0];
      if (p.flags?.includes("invalid_target") && !checked.flags.includes("invalid_target"))
        checked.flags.push("invalid_target");
      const invalid =
        origin === "file" ||
        (!p.meaningConfirmedByHuman && p.decisionState === "accepted") ||
        checked.quoteStatus !== "verified" ||
        checked.flags.some((f) => f === "invalid_target" || f === "prompt_injection_suspected");
      if (invalid && p.decisionState === "accepted") {
        const target = claims.find((c) => c.id === (p.targetClaimId ?? "reply-" + p.id));
        if (target?.lastUpdatedTurn === 2) {
          target.approvalState = "needs_reapproval";
          target.meaningConfirmedByHuman = false;
        }
        const question = questions.find((q) => q.id === p.targetQuestionId);
        if (question) {
          question.resolvedInTurn2 = false;
          question.resolutionQuote = null;
        }
      }
      const decisionState = invalid && p.decisionState === "accepted" ? ("pending" as const) : p.decisionState;
      return {
        ...checked,
        beforeSnapshot: p.beforeSnapshot,
        decisionState,
        meaningConfirmedByHuman: decisionState === "accepted" && p.meaningConfirmedByHuman,
      };
    });
    const session = { ...data, claims, questions, proposals, audit: history.slice(-10000) };
    exportSessionJson(session);
    return { ok: true, session };
  } catch {
    return {
      ok: false,
      error: "This draft is damaged or uses an unsupported format. Choose a valid .briefready.json file.",
    };
  }
}

export function loadSession(): RestoreResult | null {
  try {
    const raw = localStorage.getItem(sessionKey);
    return raw === null ? null : importSessionJson(raw, "browser");
  } catch {
    return { ok: false, error: "Browser storage is unavailable. Export a file to keep your work." };
  }
}

export function clearAllLocalData(expected?: string | null) {
  try {
    if (expected !== undefined && localStorage.getItem(sessionKey) !== expected) return false;
    localStorage.removeItem(sessionKey);
    return true;
  } catch {
    return false;
  }
}
