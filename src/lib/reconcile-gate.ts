import { z } from "zod";
import {
  ClaimCategorySchema,
  DiffFields,
  type LlmReconcileSchema,
  type VerifiedClaim,
  type VerifiedDiffProposal,
} from "./schemas";
import { detectImplementationFork, inspectClaimEvidence } from "./trust-gate";

export const compactClaim = z
  .object({
    id: z.string().min(1).max(128),
    title: z.string().min(1).max(180),
    detail: z.string().max(2000).default(""),
    category: ClaimCategorySchema,
    approvalState: z.enum(["approved", "pending", "needs_reapproval"]).default("pending"),
    selectedForkOption: z.enum(["A", "B"]).nullable().default(null),
  })
  .strict();
export const compactQuestion = z
  .object({ id: z.string().min(1).max(128), question: z.string().min(1).max(2000) })
  .strict();
type Target = Pick<VerifiedClaim, "id" | "title" | "detail" | "category" | "approvalState"> &
  Partial<Pick<VerifiedClaim, "implementationForks">> & { selectedForkOption?: "A" | "B" | null };

export function snapshot(c: Target) {
  return {
    title: c.title,
    detail: c.detail,
    category: c.category,
    approvalState: c.approvalState,
    selectedForkOption: c.implementationForks?.[0]?.selectedOption ?? c.selectedForkOption ?? null,
  };
}

export function explicitForkExclusion(quote: string, forkId: string) {
  const names: Record<string, string> = {
    booking: "live (?:calendar|booking)",
    "online-shop": "(?:cart|checkout|full online shop)",
    portal: "custom dashboard",
    cms: "custom editor",
  };
  const lean: Record<string, RegExp> = {
    booking: /\b(?:request form|form|whatsapp|diary)\b/i,
    "online-shop": /catalog|whatsapp|enquir/i,
    portal: /hosted|link/i,
    cms: /hosted|builder/i,
  };
  if (
    !(/\boption a\b/i.test(quote) || lean[forkId]?.test(quote)) ||
    /\b(?:vaddu|oddu|akkarledu|nahi|never mind|don['’]t)\b/i.test(quote) ||
    /\b(?:no|skip|without|drop|exclude)\s+(?:the )?(?:option a|form|request|booking|shop)\b/i.test(quote)
  )
    return false;
  return new RegExp(
    "\\b(?:skip|no|without|exclude|drop)\\s+(?:the )?(?:option b|" + names[forkId] + ")\\b",
    "i",
  ).test(quote);
}

export function verifyReconciliation(
  reply: string,
  claims: readonly Target[],
  questions: readonly { id: string }[],
  extraction: z.infer<typeof LlmReconcileSchema>,
  source: "manual" | "ai" = "ai",
) {
  const stats = {
    candidateProposalCount: extraction.proposals.length,
    unverifiedQuotes: 0,
    upgradedConflicts: 0,
    downgradedProposals: 0,
    droppedInvalidTargets: 0,
  };
  const proposals = extraction.proposals.map((raw): VerifiedDiffProposal => {
    const p = DiffFields.parse(
      Object.fromEntries(Object.keys(DiffFields.shape).map((k) => [k, raw[k as keyof typeof raw]])),
    );
    const target = claims.find((c) => c.id === p.targetClaimId);
    const evidence = inspectClaimEvidence(
      {
        id: p.id,
        title: "",
        detail: "",
        category: p.proposedCategory,
        exactQuote: p.exactQuote,
        implementationOpen: false,
        impactedTaskIds: [],
      },
      reply,
    );
    const flags = evidence.trustFlags;
    const invalid =
      (p.targetClaimId && !target) || (p.targetQuestionId && !questions.some((q) => q.id === p.targetQuestionId));
    if (invalid) {
      stats.droppedInvalidTargets++;
      flags.push("invalid_target");
      p.action = "new_claim";
      p.targetClaimId = p.targetQuestionId = p.proposedForkOption = null;
    }
    if (evidence.quoteStatus !== "verified") {
      stats.unverifiedQuotes++;
      if (!flags.includes("unverified_quote")) flags.push("unverified_quote");
    }
    const negative = flags.some((f) =>
      ["negation_detected", "hinglish_exclusion", "scope_reversal", "scope_deferred", "client_owned"].includes(f),
    );
    const uncertain = flags.some((f) =>
      [
        "question_detected",
        "hedge_word",
        "conflicting_deadline",
        "prompt_injection_suspected",
        "unverified_quote",
        "invalid_target",
      ].includes(f),
    );
    const forks =
      target?.implementationForks ??
      detectImplementationFork({
        ...p,
        exactQuote: null,
        title: target?.title ?? "",
        detail: target?.detail ?? "",
        category: p.proposedCategory,
        implementationOpen: false,
        impactedTaskIds: [],
      });
    const explicitB =
      target &&
      !uncertain &&
      forks.length === 1 &&
      explicitForkExclusion(p.exactQuote ?? "", forks[0].id) &&
      !flags.includes("scope_reversal");
    // The client chose a lean implementation and declined only its upgrade.
    if (explicitB) {
      p.action = "resolve_fork";
      p.proposedForkOption = "A";
      p.proposedCategory = "Confirmed";
    } else if (negative && target?.category === "Confirmed") {
      if (p.action !== "supersede_or_conflict") stats.upgradedConflicts++;
      p.action = "supersede_or_conflict";
      p.proposedForkOption = null;
      p.proposedCategory = uncertain ? "Unclear" : "Excluded";
    } else if (uncertain || (negative && p.proposedCategory === "Confirmed")) p.proposedCategory = "Unclear";
    if (p.action === "resolve_fork" && forks.length !== 1) {
      flags.push("invalid_target");
      p.proposedCategory = "Unclear";
    }
    if (raw.proposedCategory === "Confirmed" && p.proposedCategory !== "Confirmed") stats.downgradedProposals++;
    return {
      ...p,
      flags,
      quoteStatus: evidence.quoteStatus,
      offsets: evidence.quoteOffsets,
      source,
      decisionState: "pending",
      meaningConfirmedByHuman: false,
      beforeSnapshot: target ? snapshot(target) : null,
    };
  });
  return { replySummary: extraction.replySummary, proposals, beforeVerification: stats };
}
