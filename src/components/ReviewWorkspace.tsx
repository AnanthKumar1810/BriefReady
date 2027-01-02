import { ReconcilePanel,type ReplyProps } from "./ReconcilePanel";
import { ReadinessBar } from "./ReadinessBar";
import type { readiness } from "@/lib/readiness";
import { useState } from "react";
import { ClipboardCheck, MessagesSquare, Plus, Scissors, ShoppingBag, Stethoscope, ArrowUpRight } from "lucide-react";
import { ClaimCategorySchema, type RankedQuestion, type VerifiedClaim } from "@/lib/schemas";
import { ClaimCard, ClaimForm, claimEvidence } from "./ClaimCard";
import { sampleClientMessages } from "@/lib/samples";
import { QuestionsPanel, type DraftQuestion } from "./QuestionsPanel";

export function ReviewWorkspace({ loadSample, session,changeReply,applyDecision,report, source, claims, ranked, selectedId, showEvidence, addClaim, updateClaim, addQuestion, updateImpacts }: ReplyProps & {
  loadSample: (message: string) => void;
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
    <section id="review" tabIndex={-1} className="panel review-pane" aria-labelledby="review-title">
      <div className="review-tabs"><button id="review-scope" className="filter" aria-pressed={!second} onClick={()=>setSecond(false)}><ClipboardCheck size={16}/> Review scope</button>
        <button className="filter" aria-pressed={second} onClick={()=>setSecond(true)} aria-label="Reconcile Reply (Turn 2)"><MessagesSquare size={16}/> Client reply</button></div>
      {second?<ReconcilePanel key={source} session={session} changeReply={changeReply} applyDecision={applyDecision}/>:<>
      <div className="panel-heading spaced">
        <div className="panel-heading"><div><h2 id="review-title">Requirements</h2><p>Check the evidence and approve each item.</p></div></div>
        {!adding && <button id="add-claim" className="button secondary" onClick={() => setAdding(true)}><Plus size={16} aria-hidden /> Add Claim</button>}
      </div>
      {claims.length > 0 && <div className="filters" role="group" aria-label="Filter claims">
        {(["All", ...ClaimCategorySchema.options] as const).map((category) => (
          <button key={category} className="filter" aria-pressed={!targets.length && filter === category} onClick={() => { setBlocker(""); setFilter(category); }}>
            {category}<span>{category === "All" ? claims.length : claims.filter((item) => item.category === category).length}</span>
          </button>
        ))}
      </div>}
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
      {!source.trim() && !claims.length && !adding && (
        <div className="examples">
          <h3>Explore an example</h3>
          {([
            ["Salon website","Compare booking options",Scissors],
            ["Boutique shop","Separate the catalog from checkout",ShoppingBag],
            ["Clinic redesign","Spot conflicting deadlines",Stethoscope]
          ] as const).map(([name,hint,Icon],i)=>
            <button type="button" key={name} aria-label={name} onClick={()=>loadSample(sampleClientMessages[i].message)}>
              <span className="symbol"><Icon size={21}/></span>
              <span><strong>{name}</strong><small>{hint}</small></span>
              <ArrowUpRight size={17}/>
            </button>)}
        </div>
      )}
      {visible.length === 0 && !adding && !!(source.trim() || claims.length) && (
        <div className="empty">
          <h3>{claims.length ? "No matching requirements" : "Ready to review"}</h3>
          <p>{claims.length ? "Choose another filter to see the other requirements." : "Select Add Claim to enter a requirement or analyze the message with AI."}</p>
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
