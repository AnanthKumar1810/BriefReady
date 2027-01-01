import { z } from "zod";
import { LlmCandidateClaimSchema, LlmCandidateQuestionSchema, type VerifiedClaim } from "./schemas";
import { detectAndRedactPii } from "./redactor";
import { downgradeFlags, detectImplementationFork, inspectClaimEvidence } from "./trust-gate";

export const sessionKey = "briefready:session:v1";
export const maxSessionSize = 4_000_000;
const actions = z.enum([
  "PII Redacted", "AI Draft Verified", "Quote Confirmed & Approved",
  "Claim Edited (Approval Expired)", "Fork Option Selected",
  "Session Imported & Re-Verified", "Manual Claim Added", "Approval Requires Review",
]);
const entry = z.strictObject({
  timestamp: z.iso.datetime(), action: actions, detail: z.string().max(2000),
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
  id, selectedOption: z.enum(["A", "B"]).optional(),
  title: z.string().optional(), detail: z.string().optional(),
  options: z.strictObject({ A: choice, B: choice }).optional(),
});
const claimSchema = LlmCandidateClaimSchema.extend({
  id, impactedTaskIds: links, source: z.enum(["human", "ai"]),
  approvalState: z.enum(["pending", "approved", "needs_reapproval"]),
  meaningConfirmedByHuman: z.boolean().default(false),
  implementationForks: z.array(fork).max(4),
  // Accept cached evidence for validation only. None survives a restore.
  quoteStatus: z.enum(["verified", "unverified", "not_found", "not_applicable"]).optional(),
  quoteOffsets: offsets.nullable().optional(), offsets: offsets.nullable().optional(),
  trustFlags: flags.optional(), flags: flags.optional(),
  trustEvidence: z.array(z.strictObject({ flag: z.string(), offsets })).optional(),
});
const sessionSchema = z.strictObject({
  version: z.literal(1), source: z.string().max(24000), summary: z.string(),
  mode: z.enum(["manual", "ai"]), hasDraft: z.boolean(),
  claims: z.array(claimSchema).max(250),
  questions: z.array(LlmCandidateQuestionSchema.extend({ id, impactedTaskIds: links })).max(500),
  audit: z.array(entry).max(10000),
}).refine(s => [s.claims, s.questions].every(items =>
  new Set(items.map(item => item.id)).size === items.length));

type Stored = z.infer<typeof sessionSchema>;
export type Session = Omit<Stored, "claims"> & { claims: VerifiedClaim[] };
export type RestoreResult = { ok: true; session: Session } | { ok: false; error: string };

// Keep only editable fields and option IDs. Rebuild evidence and fork wording locally.
function sanitize(data: Stored): Stored {
  const { redactedText, findings } = detectAndRedactPii(data.source);
  const tokens = new Map(findings.map(item => [item.original, item.placeholder]));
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
    ...data, source: redactedText, summary: clean(data.summary),
    claims: data.claims.map(c => ({
      id: c.id, title: clean(c.title), detail: clean(c.detail), category: c.category,
      exactQuote: c.exactQuote === null ? null : clean(c.exactQuote),
      impactedTaskIds: c.impactedTaskIds, implementationOpen: c.implementationOpen,
      source: c.source, approvalState: c.approvalState, meaningConfirmedByHuman: c.meaningConfirmedByHuman,
      implementationForks: c.implementationForks.map(({ id, selectedOption }) => ({ id, selectedOption })),
    })),
    // AI questions also carry computed rank, priority and impactCount. Recompute those on review.
    questions: data.questions.map(q => ({
      id: q.id, question: clean(q.question), reason: clean(q.reason), impactedTaskIds: q.impactedTaskIds,
    })),
    audit: data.audit.map(e => ({ ...e, detail: clean(e.detail) })),
  };
}

export function exportSessionJson(session: Session) {
  const raw = JSON.stringify(sessionSchema.parse(sanitize(session)));
  if (new Blob([raw]).size > maxSessionSize) throw new Error("This draft is too large to save.");
  return raw;
}

export function importSessionJson(raw: string, origin: "file" | "browser" = "file"): RestoreResult {
  try {
    if (new Blob([raw]).size > maxSessionSize) throw new Error();
    const parsed = sessionSchema.parse(JSON.parse(raw));
    const data = sanitize(parsed);
    const history = [...data.audit];
    if (parsed.source !== data.source) history.push(audit("PII Redacted", "Private details masked during restore"));
    const claims = data.claims.map((c): VerifiedClaim => {
      const evidence = inspectClaimEvidence(c, data.source);
      const implementationForks = detectImplementationFork(c).map(f => ({
        ...f, selectedOption: c.implementationForks.find(saved => saved.id === f.id)?.selectedOption,
      }));
      const claim: VerifiedClaim = { ...c, ...evidence, implementationForks };
      if (claim.approvalState !== "approved") return { ...claim, meaningConfirmedByHuman: false };
      const reasons: string[] = [];
      if (!claim.meaningConfirmedByHuman) reasons.push("human confirmation is missing");
      const warnings = claim.trustFlags.filter(flag =>
        flag === "unverified_quote" || flag === "prompt_injection_suspected" ||
        (claim.category === "Confirmed" && downgradeFlags.has(flag)));
      if (warnings.length) reasons.push("check the source wording (" + warnings.join(", ") + ")");
      if (!reasons.length) return claim;
      history.push(audit("Approval Requires Review", claim.title.slice(0, 150) + " — " + reasons.join(", ")));
      return { ...claim, approvalState: "needs_reapproval", meaningConfirmedByHuman: false };
    });
    history.push(audit("Session Imported & Re-Verified", origin === "file" ? "Session file" : "Saved browser draft"));
    return { ok: true, session: { ...data, claims, audit: history } };
  } catch {
    return { ok: false, error: "This draft is damaged or uses an unsupported format. Choose a valid .briefready.json file." };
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

export function clearAllLocalData() {
  try {
    localStorage.removeItem(sessionKey);
    return true;
  } catch {
    return false;
  }
}
