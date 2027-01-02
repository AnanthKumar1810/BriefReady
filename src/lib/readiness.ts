import { isApproved } from "./schemas";
import type { reviewDetails } from "./trust-gate";

export function readiness(review: ReturnType<typeof reviewDetails>) {
  let total = review.total;
  const groups = {
    dimensions: { ids: review.missing, one: "missing core dimension", many: "missing core dimensions" },
    forks: { ids: [] as string[], one: "implementation fork needs an option selected", many: "implementation forks need an option selected" },
    quotes: { ids: [] as string[], one: "unverified quote", many: "unverified quotes" },
    edits: { ids: [] as string[], one: "edited claim needs re-approval", many: "edited claims need re-approval" },
    pending: { ids: [] as string[], one: "claim needs approval", many: "claims need approval" },
  };
  for (const claim of review.claims) {
    if (claim.id.startsWith("core-") && claim.category === "Missing") continue;
    total++;
    if (claim.approvalState === "needs_reapproval") groups.edits.ids.push(claim.id);
    if (claim.approvalState !== "needs_reapproval" && !isApproved(claim)) groups.pending.ids.push(claim.id);
    if (claim.exactQuote || claim.quoteStatus !== "not_applicable") {
      total++;
      if (claim.quoteStatus !== "verified") groups.quotes.ids.push(claim.id);
    }
    if (claim.category === "Confirmed") for (const fork of claim.implementationForks) {
      total++;
      if (!fork.selectedOption) groups.forks.ids.push(claim.id);
    }
  }
  const blockers = Object.entries(groups).flatMap(([key, { ids, one, many }]) =>
    ids.length ? [{ key, ids, label: ids.length + " " + (ids.length === 1 ? one : many) }] : []);
  const resolved = total - blockers.reduce((sum, group) => sum + group.ids.length, 0);
  return { total, resolved, blockers, label: resolved + " of " + total + " checks resolved" };
}
