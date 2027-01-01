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
  selectedOption?: "A" | "B";
};

export type VerifiedClaim = z.infer<typeof LlmCandidateClaimSchema> & {
  source: "ai" | "human";
  quoteStatus: QuoteVerificationStatus;
  quoteOffsets: QuoteOffsets | null;
  // In-memory only. Restored drafts use the re-verified saved source.
  evidenceSource?: string;
  trustFlags: TrustFlag[];
  trustEvidence?: { flag: TrustFlag; offsets: QuoteOffsets }[];
  implementationForks: ImplementationFork[];
  approvalState: ApprovalState;
  meaningConfirmedByHuman: boolean;
};

export type RankedQuestion = z.infer<typeof LlmCandidateQuestionSchema> & {
  rank: number;
  impactCount: number;
  priority: "High" | "Medium" | "Low";
};

export function approveClaim(
  claim: VerifiedClaim,
  meaningConfirmed: boolean,
): VerifiedClaim {
  if (
    meaningConfirmed !== true ||
    (claim.source === "ai" &&
      claim.category === "Confirmed" &&
      claim.quoteStatus === "not_found")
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
