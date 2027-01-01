import type { Comparison } from "./useDraftAnalysis";

const reasons: Record<string, string> = {
  scope_deferred: "This may be for a later phase.",
  client_owned: "The client may be handling this work.",
  unverified_quote: "quote not found",
  missing_quote: "no quote supplied",
  negation_detected: "negative wording",
  hinglish_exclusion: "exclusion or deferral",
  question_detected: "client question",
  scope_reversal: "request withdrawn",
  prompt_injection_suspected: "possible attempt to override instructions",
};

export function ComparisonView({ summary }: { summary: Comparison | null }) {
  if (!summary) return <p>Run AI analysis to inspect before-and-after Trust Gate diffs.</p>;
  return <div className="comparison">
    <p>Last AI analysis · {summary.candidateCount} candidate {summary.candidateCount === 1 ? "claim" : "claims"} before verification. Later edits are separate.</p>
    <h3>Quotes that could not be verified ({summary.unverifiedQuotes.length})</h3>
    {summary.unverifiedQuotes.map(c => <p key={c.id}>{c.title} — {c.quoteStatus === "not_applicable" ? "no quote supplied" : "quote not found"}</p>)}
    <h3>Confirmed → Unclear ({summary.downgraded.length})</h3>
    {summary.downgraded.map(c => <p key={c.id}>{c.title} — {c.reasons.map(flag => reasons[flag]).join(", ")}</p>)}
    <h3>Missing details added by BriefReady ({summary.addedMissingDimensions.length})</h3>
    {summary.addedMissingDimensions.map(title => <p key={title}>{title}</p>)}
  </div>;
}
