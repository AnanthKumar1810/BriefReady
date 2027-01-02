import { ReconcilePanel,type ReplyProps } from "./ReconcilePanel";
import { ReadinessBar } from "./ReadinessBar";
import type { readiness } from "@/lib/readiness";
import { useState } from "react";
import { ClipboardCheck, Layers3, Plus } from "lucide-react";
import { ClaimCategorySchema, type RankedQuestion, type VerifiedClaim } from "@/lib/schemas";
import { ClaimCard, ClaimForm, claimEvidence } from "./ClaimCard";
import { QuestionsPanel, type DraftQuestion } from "./QuestionsPanel";

export function ReviewWorkspace({ session,changeReply,applyDecision,report, source, claims, ranked, selectedId, showEvidence, addClaim, updateClaim, addQuestion, updateImpacts }: ReplyProps & {
  report: ReturnType<typeof readiness>;
  source: string;
  claims: VerifiedClaim[];
  ranked: RankedQuestion[];
  selectedId: string | null;
  showEvidence: (id: string) => void;
  addClaim: (claim: VerifiedClaim) => void;
  updateClaim: (claim: VerifiedClaim) => void;
  addQuestion: (draft: DraftQuestion) => void;
  updateImpacts: (id: string, impacts: string[]) => void;
}) {
  const [second,setSecond]=useState(false);
  const [filter, setFilter] = useState<VerifiedClaim["category"] | "All">("All");
  const [adding, setAdding] = useState(false);
  const [blocker, setBlocker] = useState("");
  const targets = report.blockers.find(group => group.key === blocker)?.ids ?? [];
  const visible = targets.length ? claims.filter(item => targets.includes(item.id)) : filter === "All" ? claims : claims.filter(({ category }) => category === filter);

  return (
    <>
      <ReadinessBar report={report} select={(key, firstId) => {
        setSecond(false);
        setFilter("All");
        setBlocker(key);
        requestAnimationFrame(() => document.getElementById("claim-" + firstId)?.focus());
      }} />
    <section className="panel review-pane" aria-labelledby="review-title">
      <div className="review-tabs"><button id="review-scope" className="filter" aria-pressed={!second} onClick={()=>setSecond(false)}>Review scope</button>
        <button className="filter" aria-pressed={second} onClick={()=>setSecond(true)}>Reconcile Reply (Turn 2)</button></div>
      {second?<ReconcilePanel key={source} session={session} changeReply={changeReply} applyDecision={applyDecision}/>:<>
      <div className="panel-heading spaced">
        <div className="panel-heading"><span className="section-icon"><ClipboardCheck size={19} aria-hidden /></span><div><h2 id="review-title">Scope review</h2><p>Verify claims and approve what belongs in the brief.</p></div></div>
        {!adding && <button id="add-claim" className="button secondary" onClick={() => setAdding(true)}><Plus size={16} aria-hidden /> Add Claim</button>}
      </div>
      <div className="filters" role="group" aria-label="Filter claims">
        {(["All", ...ClaimCategorySchema.options] as const).map((category) => (
          <button key={category} className="filter" aria-pressed={!targets.length && filter === category} onClick={() => { setBlocker(""); setFilter(category); }}>
            {category}<span>{category === "All" ? claims.length : claims.filter((item) => item.category === category).length}</span>
          </button>
        ))}
      </div>
      {adding && (
        <ClaimForm submitLabel="Save claim" onCancel={() => setAdding(false)} onSave={(fields) => {
          const claim: VerifiedClaim = {
            ...fields, id: crypto.randomUUID(), source: "human", implementationOpen: false, impactedTaskIds: [],
            approvalState: "pending", meaningConfirmedByHuman: false, trustFlags: [],
            quoteStatus: "not_applicable", quoteOffsets: null, implementationForks: [],
          };
          addClaim({ ...claim, ...claimEvidence(claim, source) });
          setBlocker("");
          setFilter("All");
          setAdding(false);
        }} />
      )}
      {visible.length === 0 && !adding && (
        <div className="empty">
          <span className="empty-icon"><Layers3 size={26} aria-hidden /></span>
          <h3>{claims.length ? `No ${filter.toLowerCase()} claims` : "Start with one claim"}</h3>
          <p>{claims.length ? "Try a different filter to see your other claims."
            : source.trim() ? "Select Add Claim and enter one thing your client wants, rules out, or still needs to clarify."
              : "Paste a client message or try a sample to see a requirement next to its source."}</p>
        </div>
      )}
      <div className="claims">{visible.map((claim) => <ClaimCard key={claim.id} claim={claim} source={claim.evidenceSource ?? source}
        selected={selectedId === claim.id} onSelect={() => showEvidence(claim.id)} onUpdate={updateClaim} />)}</div>
      <QuestionsPanel claims={claims} questions={ranked} addQuestion={addQuestion} updateImpacts={updateImpacts} />
    </>}
    </section>
    </>
  );
}
