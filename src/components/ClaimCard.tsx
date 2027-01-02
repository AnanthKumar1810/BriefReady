import { useState, type FormEvent } from "react";
import { AlertTriangle, Check, Pencil, Quote } from "lucide-react";
import { isApproved, approveClaim, ClaimCategorySchema, editClaim, type TrustFlag, type VerifiedClaim } from "@/lib/schemas";
import { proposal, detectImplementationFork, inspectClaimEvidence } from "@/lib/trust-gate";

type ClaimFields = Pick<VerifiedClaim, "title" | "detail" | "category" | "exactQuote">;

export const warningLabels: Record<TrustFlag, string> = {
  multiple_quote_matches: "Quote appears more than once. Check the highlighted occurrence.",
  quote_unverified: "Quote not found in message",
  quote_not_found: "Quote not found in message",
  source_conflict: "Conflicting source details",
  invalid_target: "Unknown target",
  scope_deferred: "This may be for a later phase.",
  client_owned: "The client may be handling this work.",
  unverified_quote: "Quote not found in message",
  prompt_injection_suspected: "Possible instructions to the AI. Check the client request carefully.",
  missing_quote: "No source quote added",
  question_detected: "The client asked a question. Confirm what they want.",
  scope_reversal: "The client appears to have withdrawn this request.",
  negation_detected: "Possible exclusion in the message",
  hinglish_exclusion: "Possible exclusion / Hinglish negation",
  hedge_word: "Tentative wording",
  conflicting_date: "Check the different dates in the message.",
  conflicting_deadline: "Resolve conflicting delivery dates before confirming this work.",
};
const defaultFields: ClaimFields = { title: "", detail: "", category: "Confirmed", exactQuote: null };

export function ClaimForm({ initial = defaultFields, onSave, onCancel, submitLabel }: {
  initial?: ClaimFields;
  onSave: (fields: ClaimFields) => void;
  onCancel: () => void;
  submitLabel: string;
}) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get("title")).trim();
    if (!title) return setError("Enter a claim title.");
    onSave({
      title,
      detail: String(data.get("detail")).trim(),
      category: ClaimCategorySchema.parse(data.get("category")),
      exactQuote: String(data.get("quote")).trim() || null,
    });
  }
  return (
    <form className="stack form" onSubmit={submit}>
      <div className="form-row">
        <label>Claim title<input name="title" autoFocus required maxLength={180} defaultValue={initial.title} placeholder="e.g. Add online booking" /></label>
        <label>Category<select name="category" defaultValue={initial.category}>{ClaimCategorySchema.options.map((value) => <option key={value}>{value}</option>)}</select></label>
      </div>
      <label>Details<textarea name="detail" rows={2} maxLength={2000} defaultValue={initial.detail} placeholder="What did the client ask for?" /></label>
      <label>Exact quote <span className="muted">— required for Confirmed work.</span><textarea name="quote" rows={2} maxLength={12000} defaultValue={initial.exactQuote ?? ""} placeholder="Paste the relevant phrase from the client message" /></label>
      {error && <p className="warning-text" role="alert">{error}</p>}
      <div className="actions"><button className="button primary" type="submit">{submitLabel}</button><button type="button" className="button ghost" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export function claimEvidence(claim: VerifiedClaim, source: string) {
  const implementationForks = detectImplementationFork(claim).map((fork) => {
    const previous = claim.implementationForks.find(({ id }) => id === fork.id);
    return previous?.selectedOption ? { ...fork, selectedOption: previous.selectedOption, clientExcludedB:previous.clientExcludedB && claim.exactQuote===claim.turn2Quote } : fork;
  });
  return {
    ...inspectClaimEvidence(claim, source),
    implementationForks,
  };
}

export function ClaimCard({ claim, source, selected, onSelect, onUpdate }: {
  claim: VerifiedClaim;
  source: string;
  selected: boolean;
  onSelect: () => void;
  onUpdate: (claim: VerifiedClaim) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmedClaim, setConfirmedClaim] = useState<VerifiedClaim | null>(null);
  const [error, setError] = useState("");
  const core = claim.id.startsWith("core-") && claim.category === "Missing";
  const approved = isApproved(claim);
  const verified = approved ? claim.meaningConfirmedByHuman : confirmedClaim === claim;
  const warnings = [...new Set(claim.trustFlags.map((flag) => warningLabels[flag]))];

  function save(fields: ClaimFields) {
    const next = { ...claim, ...fields };
    onUpdate(editClaim(claim, { ...fields, ...claimEvidence(next, source) }));
    setEditing(false);
    setError("");
  }

  function approve() {
    const next = approveClaim(claim, verified);
    if (next === claim) {
      setError(claim.category === "Confirmed" && claim.quoteStatus !== "verified"
        ? "Paste the exact words from the client message before approving this Confirmed claim."
        : "Check the quote and category first. Excluded, withdrawn or uncertain work cannot be confirmed.");
      return;
    }
    setError("");
    onUpdate(next);
  }

  return (
    <article data-tone={claim.approvalState === "needs_reapproval" ? "Unclear" : claim.category} id={"claim-" + claim.id} tabIndex={-1} role={core ? "group" : undefined} className={`claim-card${selected ? " selected" : ""}`} onClick={(event) => {
      if (!(event.target as HTMLElement).closest("button, input, textarea, select, label, form")) onSelect();
    }}>
      <div className="claim-head">
        {!editing && <h3><button className="claim-title" onClick={onSelect} aria-pressed={selected}>{claim.title}</button></h3>}
        <div className="claim-badges">
          <span className={`badge category ${claim.category.toLowerCase()}`}>{claim.category}</span>
          <span className={`badge ${approved ? "confirmed" : claim.approvalState === "needs_reapproval" ? "unclear" : ""}`}>
            {approved ? "Approved" : claim.approvalState === "needs_reapproval" ? "Needs Re-Approval" : core ? "Needs details" : "Pending review"}
          </span>
        </div>
        {!editing && <button className="button ghost small" onClick={() => setEditing(true)}><Pencil size={13} aria-hidden /> Edit</button>}
      </div>
      {editing ? <ClaimForm initial={claim} onSave={save} onCancel={() => setEditing(false)} submitLabel="Save changes" /> : (
        <>

          {claim.detail && <p className="claim-detail">{claim.detail}</p>}
          {claim.exactQuote && (
            <button className="quote-pill" onClick={onSelect} disabled={!claim.quoteOffsets}><Quote size={14} aria-hidden /><span>{claim.exactQuote}</span></button>
          )}
          {warnings.length > 0 && <ul className="warning-list">{warnings.map((warning) => <li key={warning}><AlertTriangle size={13} aria-hidden />{warning}</li>)}</ul>}
          {claim.category === "Confirmed" && claim.source === "human" && !claim.exactQuote && (
            <p className="warning-text">Select Edit and paste the client’s exact words before confirming this work.</p>
          )}
          {claim.category === "Confirmed" && claim.implementationForks.map((fork) => (
            <fieldset className="fork" key={fork.id}>
              <legend>{fork.title} options</legend>
              <div className="fork-options">
                {(["A", "B"] as const).map((option) => (
                  <label className="fork-option" key={option}>
                    <input type="radio" name={`fork-${claim.id}-${fork.id}`} checked={fork.selectedOption === option}
                      onChange={() => {
                        setError("");
                        onUpdate(editClaim(claim, { implementationForks: claim.implementationForks.map((item) =>
                          item.id === fork.id ? { ...item, clientExcludedB: false, selectedOption: option } : item) }));
                      }} />
                    <span><strong>Option {option} · {option === "A" ? "Lean/Fast" : "Full Custom"} · {fork.options[option].title}</strong><span>{fork.options[option].detail}</span></span>
                  </label>
                ))}
              </div>
              {fork.clientExcludedB && <p>Option B · Client-confirmed exclusion</p>}
              {fork.selectedOption === "A" && !fork.clientExcludedB && <p className="warning-text">Option B · {proposal}</p>}
            </fieldset>
          ))}
          {core ? <p className="muted">Select Edit to add the answer and change the category.</p> : <div className="approval">
            <label className="check"><input type="checkbox" checked={verified} disabled={approved} onChange={(event) => {
              setConfirmedClaim(event.target.checked ? claim : null);
              setError("");
            }} />
              <span>{claim.category === "Confirmed" || claim.quoteOffsets || claim.exactQuote ? "I verified the quote matches this requirement" : "I verified this requirement with the client"}</span>
            </label>
            <button className="button primary small" onClick={approve} disabled={!verified || approved}><Check size={15} aria-hidden />{approved ? "Approved" : "Approve"}</button>
          </div>}
          {error && <p className="warning-text" role="alert">{error}</p>}
        </>
      )}
    </article>
  );
}
