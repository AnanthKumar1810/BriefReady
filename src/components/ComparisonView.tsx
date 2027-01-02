import type { Comparison } from "./useDraftAnalysis";

const reasons: Record<string, string> = {
  hedge_word: "tentative wording",
  conflicting_deadline: "conflicting dates",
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
  const absent = summary.unverifiedQuotes.filter(c => c.quoteStatus === "not_applicable");
  const unmatched = summary.unverifiedQuotes.filter(c => c.quoteStatus !== "not_applicable");
  return <div className="comparison">
    <dl className="metrics">
      <div><dt>Candidate claims</dt><dd>{summary.candidateCount}</dd></div>
      <div><dt>Confirmed → Unclear</dt><dd>{summary.downgraded.length}</dd></div>
      <div><dt>Missing details added</dt><dd>{summary.addedMissingDimensions.length}</dd></div>
      <div><dt>Unverified quotes</dt><dd>{unmatched.length}</dd></div>
    </dl>
    <p>Last AI analysis · {summary.candidateCount} candidate {summary.candidateCount === 1 ? "claim" : "claims"} before verification. Later edits are separate.</p>
    <h3>Quotes not found in the message ({unmatched.length})</h3>
    {unmatched.map(c => <p key={c.id}>{c.title} — check the quoted text</p>)}
    {absent.length > 0 && <>
      <h3>Claims without a source quote ({absent.length})</h3>
      {absent.map(c => <p key={c.id}>{c.title} — no quote supplied</p>)}
    </>}
    <h3>Confirmed → Unclear ({summary.downgraded.length})</h3>
    {summary.downgraded.map(c => <p key={c.id}>{c.title} — {c.reasons.map(flag => reasons[flag]).join(", ")}</p>)}
    <h3>Missing details added by BriefReady ({summary.addedMissingDimensions.length})</h3>
    {summary.addedMissingDimensions.map(title => <p key={title}>{title}</p>)}
  </div>;
}
