import { z } from "zod";
// Avoid Zod’s dynamic-code capability probe under the browser CSP.
if (typeof window !== "undefined") z.config({ jitless: true });

export const ClaimCategorySchema = z.enum([
  "Confirmed",
  "Unclear",
  "Missing",
  "Excluded",
]);

export const LlmCandidateClaimSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    detail: z.string(),
    category: ClaimCategorySchema,
    implementationOpen: z.boolean(),
    exactQuote: z.string().nullable(),
    impactedTaskIds: z.array(z.string()),
  })
  .strict();

export const LlmCandidateQuestionSchema = z
  .object({
    id: z.string(),
    question: z.string(),
    reason: z.string(),
    impactedTaskIds: z.array(z.string()),
  })
  .strict();

export const LlmExtractionSchema = z
  .object({
    projectSummary: z.string(),
    claims: z.array(LlmCandidateClaimSchema),
    questions: z.array(LlmCandidateQuestionSchema),
  })
  .strict();

export type QuoteVerificationStatus =
  | "unverified"
  | "verified"
  | "not_found"
  | "not_applicable";

export type TrustFlag =
  | "invalid_target"
  | "scope_deferred"
  | "client_owned"
  | "multiple_quote_matches"
  | "quote_unverified"
  | "quote_not_found"
  | "source_conflict"
  | "unverified_quote"
  | "prompt_injection_suspected"
  | "missing_quote"
  | "question_detected"
  | "scope_reversal"
  | "negation_detected"
  | "hinglish_exclusion"
  | "hedge_word"
  | "conflicting_deadline"
  | "conflicting_date";

export type ApprovalState = "pending" | "approved" | "needs_reapproval";

export type QuoteOffsets = {
  start: number;
  end: number;
};

export type ImplementationFork = {
  id: string;
  title: string;
  detail: string;
  options: Record<"A" | "B", { title: string; detail: string }>;
  clientExcludedB?: boolean;
  selectedOption?: "A" | "B";
};

export type VerifiedClaim = z.infer<typeof LlmCandidateClaimSchema> & {
  source: "ai" | "human";
  quoteStatus: QuoteVerificationStatus;
  quoteOffsets: QuoteOffsets | null;
  // In-memory only. Restored drafts use the re-verified saved source.
  originTurn?: 1 | 2;
  lastUpdatedTurn?: 1 | 2;
  turn2Quote?: string | null;
  turn2Offsets?: QuoteOffsets | null;
  supersededHistory?: {turn: 1|2; title:string; detail:string; category:ClaimCategory; quote:string|null}[];
  evidenceSource?: string;
  trustFlags: TrustFlag[];
  trustEvidence?: { flag: TrustFlag; offsets: QuoteOffsets }[];
  implementationForks: ImplementationFork[];
  approvalState: ApprovalState;
  meaningConfirmedByHuman: boolean;
};

export type RankedQuestion = z.infer<typeof LlmCandidateQuestionSchema> & {
  resolvedInTurn2?: boolean;
  resolutionQuote?: string | null;
  rank: number;
  impactCount: number;
  priority: "High" | "Medium" | "Low";
};

export const downgradeFlags = new Set<TrustFlag>([
  "scope_deferred", "client_owned", "hedge_word", "conflicting_deadline",
  "missing_quote", "unverified_quote", "negation_detected", "hinglish_exclusion",
  "question_detected", "scope_reversal", "prompt_injection_suspected",
]);

export function approvalWarnings(claim: VerifiedClaim) {
  const explicitUpgradeExclusion = claim.lastUpdatedTurn === 2 && claim.turn2Quote === claim.exactQuote &&
    claim.implementationForks.length === 1 && claim.implementationForks[0].selectedOption === "A" &&
    claim.implementationForks[0].clientExcludedB;
  const warnings = claim.trustFlags.filter(flag =>
    flag === "unverified_quote" || flag === "prompt_injection_suspected" ||
    (claim.category === "Confirmed" && downgradeFlags.has(flag) &&
      !(flag === "negation_detected" && explicitUpgradeExclusion)));
  if (claim.quoteStatus === "not_found" || claim.quoteStatus === "unverified" ||
      (claim.category === "Confirmed" && (!claim.exactQuote?.trim() || !claim.quoteOffsets || claim.quoteStatus !== "verified"))) {
    warnings.push("unverified_quote");
  }
  return [...new Set(warnings)];
}

export function isApproved(claim: VerifiedClaim) {
  return claim.approvalState === "approved" && claim.meaningConfirmedByHuman && !approvalWarnings(claim).length;
}

export function approveClaim(
  claim: VerifiedClaim,
  meaningConfirmed: boolean,
): VerifiedClaim {
  if (
    meaningConfirmed !== true ||
    approvalWarnings(claim).length > 0
  ) {
    return claim;
  }

  return {
    ...claim,
    approvalState: "approved",
    meaningConfirmedByHuman: true,
  };
}

export function editClaim(
  claim: VerifiedClaim,
  patch: Partial<Omit<VerifiedClaim, "approvalState" | "meaningConfirmedByHuman">>,
): VerifiedClaim {
  // Keep approval fields under app control even if an untyped caller supplies them.
  const changes: Partial<VerifiedClaim> = { ...patch };
  delete changes.approvalState;
  delete changes.meaningConfirmedByHuman;

  const changed = Object.entries(changes).some(
    ([key, value]) =>
      JSON.stringify(claim[key as keyof VerifiedClaim]) !== JSON.stringify(value),
  );

  if (!changed) return claim;

  const edited = { ...claim, ...changes };
  return claim.approvalState === "approved"
    ? {
        ...edited,
        approvalState: "needs_reapproval",
        meaningConfirmedByHuman: false,
      }
    : edited;
}

export type ClaimCategory = z.infer<typeof ClaimCategorySchema>;
export const DiffActionSchema = z.enum(["resolve_claim","resolve_fork","supersede_or_conflict","new_claim","resolve_question"]);
const bounded = (n:number) => z.string().min(1).max(n).regex(/\S/);
export const DiffFields = z.object({
  id: bounded(64), action: DiffActionSchema,
  targetClaimId: bounded(128).nullable(), targetQuestionId: bounded(128).nullable(),
  proposedTitle: bounded(160), proposedDetail: bounded(500), proposedCategory: ClaimCategorySchema,
  proposedForkOption: z.enum(["A","B"]).nullable(), exactQuote: bounded(400).nullable(), rationale: bounded(300),
}).strict();
export const LlmDiffProposalSchema = DiffFields.refine(p =>
  (p.action === "resolve_question") === !!p.targetQuestionId &&
  (p.action !== "resolve_question" && p.action !== "new_claim") === !!p.targetClaimId &&
  (p.action === "resolve_fork") === !!p.proposedForkOption);
export const LlmReconcileSchema = z.object({
  replySummary: bounded(400), proposals: z.array(LlmDiffProposalSchema).max(30),
}).strict().refine(r => new Set(r.proposals.map(p => p.id)).size === r.proposals.length);
export type LlmDiffProposal = z.infer<typeof LlmDiffProposalSchema>;
export type DiffDecisionState = "pending" | "accepted" | "rejected";
export type VerifiedDiffProposal = LlmDiffProposal & {
  quoteStatus: QuoteVerificationStatus; offsets: QuoteOffsets|null; flags: TrustFlag[];
  decisionState: DiffDecisionState; meaningConfirmedByHuman: boolean;
  beforeSnapshot: (Pick<VerifiedClaim,"title"|"detail"|"category"|"approvalState"> & {selectedForkOption:"A"|"B"|null}) | null;
  source: "ai"|"manual";
};
