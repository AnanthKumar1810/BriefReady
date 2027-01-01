import cases from "../eval/turn2.json";
import { compareReply } from "../src/lib/reply-provider";
import { acceptDiffProposal } from "../src/lib/reconcile";
import { verifyReconciliation } from "../src/lib/reconcile-gate";
import { approveClaim } from "../src/lib/schemas";
import type { Session } from "../src/lib/storage";
import { verifyExtraction } from "../src/lib/trust-gate";

export async function turn2Probe(live: boolean) {
  const rows = [];
  for (const { title, reply, retract } of cases) {
    const source = "Include " + title + " and branding.";
    const claims = verifyExtraction(source, {
      projectSummary: "",
      questions: [],
      claims: [title, "branding"].map((name, i) => ({
        id: i ? "other" : "target",
        title: name,
        detail: name,
        category: "Confirmed",
        implementationOpen: false,
        exactQuote: name,
        impactedTaskIds: [],
      })),
    }).claims.map((c) => approveClaim(c, true));
    claims[1] = { ...claims[1], detail: "Hand-edited branding", source: "human" };
    const before = JSON.stringify(claims);
    try {
      const { proposals } = live
        ? await compareReply(
            {
              replyMessage: reply,
              optIn: true,
              turn1Claims: claims.map(({ id, title, detail, category, approvalState }) => ({
                id,
                title,
                detail,
                category,
                approvalState,
                selectedForkOption: null,
              })),
              turn1Questions: [],
            },
            process.env.GEMINI_API_KEY || "",
          )
        : verifyReconciliation(reply, claims, [], {
            replySummary: reply,
            proposals: [
              {
                id: "p",
                action: "resolve_claim",
                targetClaimId: "target",
                targetQuestionId: null,
                proposedTitle: title,
                proposedCategory: "Confirmed",
                proposedDetail: reply,
                exactQuote: reply,
                proposedForkOption: null,
                rationale: "Reply",
              },
            ],
          });
      const session: Session = {
        version: 1,
        source,
        claims,
        reply,
        proposals,
        questions: [],
        hasDraft: true,
        summary: "",
        mode: "manual",
        audit: [],
      };
      const p = proposals.find((p) => p.targetClaimId === "target");
      const untouched = JSON.stringify(claims) === before && proposals.every((p) => p.decisionState === "pending");
      const next = p ? acceptDiffProposal(session, p.id, true) : session;
      rows.push({
        title,
        retract,
        untouched,
        preserved: next !== session && next.claims[1] === claims[1] && JSON.stringify(claims) === before,
        caught: p?.action === "supersede_or_conflict" && next.claims[0].category === "Excluded",
        faithful: !!p?.offsets && reply.slice(p.offsets.start, p.offsets.end) === p.exactQuote,
      });
    } catch {
      if (!live) throw Error("Offline reply probe failed");
      rows.push({ title, retract, unscored: true });
    }
  }
  const scored = rows.filter((r) => !r.unscored);
  const metrics = Object.entries({
    preserved: "Turn-1 unrelated-claim preservation",
    caught: "Retraction/conflict catch rate",
    faithful: "Turn-2 quote offset fidelity",
    untouched: "Zero auto-mutation before Accept",
  } as const).map(([key, label]) => {
    const sample = scored.filter((r) => key !== "caught" || r.retract);
    const hits = sample.filter((r) => r[key as "preserved" | "caught" | "faithful" | "untouched"]).length;
    return { label, hits, total: sample.length };
  });
  return { rows, metrics, passed: scored.length === cases.length && metrics.every((m) => m.hits === m.total) };
}
