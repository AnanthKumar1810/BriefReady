import { isApproved } from "./schemas";
import { audit, type Session } from "./storage";
import { explicitForkExclusion, snapshot, verifyReconciliation } from "./reconcile-gate";
import { detectImplementationFork, inspectClaimEvidence, reviewDetails, withConfirmations } from "./trust-gate";
import {
  LlmDiffProposalSchema,
  type LlmDiffProposal,
  type VerifiedClaim,
  type VerifiedDiffProposal,
} from "./schemas";
import { readiness } from "./readiness";

export function createManualTurn2Diff(session: Session, proposal: LlmDiffProposal) {
  return verifyReconciliation(
    session.reply ?? "",
    reviewDetails(session.source, session.claims).claims,
    withConfirmations(session.questions, reviewDetails(session.source, session.claims).claims),
    { replySummary: "Manual review", proposals: [LlmDiffProposalSchema.parse(proposal)] },
    "manual",
  ).proposals[0];
}

export function blocked(p: VerifiedDiffProposal) {
  return (
    p.quoteStatus !== "verified" ||
    p.flags.some((f) => ["unverified_quote", "prompt_injection_suspected", "invalid_target"].includes(f)) ||
    (p.action === "resolve_question" && p.flags.includes("question_detected"))
  );
}

function decide(s: Session, p: VerifiedDiffProposal, accept: boolean) {
  const action = accept ? "Turn-2 diff accepted" : "Turn-2 diff rejected";
  return {
    ...s,
    audit: [...s.audit, audit(action, p.proposedTitle)],
    proposals: s.proposals?.map((item) =>
      item.id === p.id
        ? {
            ...item,
            decisionState: accept ? ("accepted" as const) : ("rejected" as const),
            meaningConfirmedByHuman: accept,
          }
        : item,
    ),
  };
}

export function rejectDiffProposal(s: Session, id: string): Session {
  const p = s.proposals?.find((item) => item.id === id && item.decisionState === "pending");
  return p ? decide(s, p, false) : s;
}

export function acceptDiffProposal(s: Session, id: string, meaningConfirmed: boolean): Session {
  const p = s.proposals?.find((item) => item.id === id && item.decisionState === "pending");
  if (!p || !s.reply || meaningConfirmed !== true || blocked(p)) return s;
  const claims = reviewDetails(s.source, s.claims).claims;
  const open = withConfirmations(s.questions, claims);
  const old = claims.find((c) => c.id === p.targetClaimId);
  if (p.targetClaimId && (!old || JSON.stringify(snapshot(old)) !== JSON.stringify(p.beforeSnapshot))) return s;
  const verified = verifyReconciliation(
    s.reply,
    old ? [old] : [],
    open,
    { replySummary: "Check", proposals: [p] },
    p.source,
  ).proposals[0];
  if (
    blocked(verified) ||
    p.proposedCategory !== verified.proposedCategory ||
    p.action !== verified.action ||
    p.proposedForkOption !== verified.proposedForkOption ||
    p.offsets?.start !== verified.offsets?.start ||
    p.offsets?.end !== verified.offsets?.end
  )
    return s;
  const next = decide(s, p, true);
  if (p.action === "resolve_question") {
    const target = open.find(q => q.id === p.targetQuestionId);
    if (!target) return s;
    // Materialize only the answered prompt. Other generated prompts follow the current scope.
    const { id, question, reason, impactedTaskIds } = target;
    const answered = { id, question, reason, impactedTaskIds, resolvedInTurn2: true, resolutionQuote: p.exactQuote };
    next.questions = s.questions.some(q => q.id === id)
      ? s.questions.map(q => q.id === id ? answered : q)
      : [...s.questions, answered];
  } else {
    const fork = p.action === "resolve_fork";
    if (fork && old?.implementationForks.length !== 1) return s;
    const claimId = old?.id ?? "reply-" + id;
    if (!old && s.claims.some((c) => c.id === claimId)) return s;
    const fields = {
      id: claimId,
      title: fork ? old!.title : p.proposedTitle,
      detail: fork ? old!.detail : p.proposedDetail,
      exactQuote: p.exactQuote,
      category: p.proposedCategory,
      implementationOpen: false,
      impactedTaskIds: old?.impactedTaskIds ?? [],
    };
    const previous = old
      ? [
          ...(old.supersededHistory ?? []),
          {
            turn: old.lastUpdatedTurn ?? 1,
            title: old.title,
            detail: old.detail,
            category: old.category,
            quote: old.exactQuote,
          },
        ]
      : [];
    const updated: VerifiedClaim = {
      ...old,
      ...fields,
      ...inspectClaimEvidence(fields, s.reply),
      source: p.source === "manual" ? "human" : "ai",
      originTurn: old ? (old.originTurn ?? 1) : 2,
      lastUpdatedTurn: 2,
      evidenceSource: s.reply,
      turn2Quote: p.exactQuote,
      turn2Offsets: p.offsets,
      supersededHistory: previous,
      implementationForks: fork
        ? old!.implementationForks.map((f) => ({
            ...f,
            selectedOption: p.proposedForkOption!,
            clientExcludedB: p.proposedForkOption === "A" && explicitForkExclusion(p.exactQuote!, f.id),
          }))
        : detectImplementationFork(fields),
      approvalState: "approved",
      meaningConfirmedByHuman: true,
    };
    if (!isApproved(updated)) return s;
    next.claims = s.claims.some((c) => c.id === claimId)
      ? s.claims.map((c) => (c.id === claimId ? updated : c))
      : [...s.claims, updated];
  }
  const review = reviewDetails(next.source, next.claims);
  return Object.assign(next, {
    report: readiness(review),
    ranked: withConfirmations(next.questions, review.claims),
  });
}
