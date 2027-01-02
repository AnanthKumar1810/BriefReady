import { ReconcilePanel,type ReplyProps } from "./ReconcilePanel";
import { ReadinessBar } from "./ReadinessBar";
import type { readiness } from "@/lib/readiness";
import { useState } from "react";
import { ClipboardCheck, MessagesSquare, Plus } from "lucide-react";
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
    <section id="review" tabIndex={-1} className="panel review-pane" aria-labelledby="review-title">
      <div className="review-tabs"><button id="review-scope" className="filter" aria-pressed={!second} onClick={()=>setSecond(false)}><ClipboardCheck size={16}/> Review scope</button>
        <button className="filter" aria-pressed={second} onClick={()=>setSecond(true)} aria-label="Reconcile Reply (Turn 2)"><MessagesSquare size={16}/> Client reply</button></div>
      {second?<ReconcilePanel key={source} session={session} changeReply={changeReply} applyDecision={applyDecision}/>:<>
      <div className="panel-heading spaced">
        <div className="panel-heading"><div><h2 id="review-title">Requirements</h2><p>Check the evidence and approve each item.</p></div></div>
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
          <svg className="review-art" viewBox="0 0 220 132" aria-hidden="true">
          <defs><pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1" fill="#bdcdc5"/></pattern><linearGradient id="paper" x2="0" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#e5f3ef"/></linearGradient></defs>
          <rect x="10" y="12" width="200" height="110" rx="52" fill="url(#dots)"/>
          <g transform="rotate(-13 100 70)"><rect x="67" y="20" width="72" height="91" rx="10" fill="#cbe7de" stroke="#89bfae"/></g>
          <g transform="rotate(8 112 65)"><rect x="79" y="14" width="72" height="96" rx="10" fill="url(#paper)" stroke="#70a893" strokeWidth="1.5"/>
          <path d="M94 32h27M94 44h40M94 54h34M94 64h40M94 74h20" stroke="#a2c9bc" strokeWidth="4.5" strokeLinecap="round"/><path d="M94 32h23" stroke="#218165" strokeWidth="5" strokeLinecap="round"/></g>
          <circle cx="144" cy="94" r="22" fill="#087658" stroke="white" strokeWidth="4"/><path d="m135 94 6 6 12-13" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
          <path fill="#e6a346" d="m50 40 3 8 8 3-8 3-3 8-3-8-8-3 8-3zM171 29l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>
        </svg>
          <h3>{claims.length ? `No ${filter.toLowerCase()} claims` : "Your review starts here"}</h3>
          <p>{claims.length ? "Try a different filter to see your other claims."
            : source.trim() ? "Select Add Claim and enter one thing your client wants, rules out, or still needs to clarify."
              : "Analyze a message or add a claim manually to see requirements alongside their source."}</p>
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
