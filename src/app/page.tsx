"use client";

import { Flight } from "@/components/Flight";
import { SessionControls } from "@/components/SessionControls";
import { audit, clearAllLocalData, exportSessionJson, type Session, type AuditEntry } from "@/lib/storage";
import { detectAndRedactPii } from "@/lib/redactor";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, LayoutGrid, History, Send, ShieldCheck } from "lucide-react";
import { SourcePane } from "@/components/SourcePane";
import { ReviewWorkspace } from "@/components/ReviewWorkspace";
import { CompiledOutput } from "@/components/CompiledOutput";
import type { DraftQuestion } from "@/components/QuestionsPanel";
import { useDraftAnalysis, type Comparison, type DraftInput } from "@/components/useDraftAnalysis";
import { compileOutputs } from "@/lib/compiler";
import { editClaim, type VerifiedClaim } from "@/lib/schemas";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { claimEvidence } from "@/components/ClaimCard";
import { sampleClaims, sampleClientMessages } from "@/lib/samples";
import { readiness } from "@/lib/readiness";
import { inspectClaimEvidence, reviewDetails } from "@/lib/trust-gate";

function BriefWorkspace({ reset }: { reset: () => void }) {
  const [source, setSource] = useState("");
  const [claims, setClaims] = useState<VerifiedClaim[]>([]);
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [evidence, setEvidence] = useState<{ id: string; tick: number } | null>(null);
  const [mode, setMode] = useState<"manual" | "ai">("manual");
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [summary, setSummary] = useState("");
  const [analysisNotice, setAnalysisNotice] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [sourceKey, setSourceKey] = useState(0);
  const [reviewVersion, setReviewVersion] = useState(0);
  const lastSavedRef = useRef<string | null>(null);
  const sourceVersion = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => {
    sourceVersion.current++;
    activeRequest.current?.abort();
  }, []);
  const { analyze } = useDraftAnalysis();
  const review = useMemo(() => reviewDetails(source, claims), [source, claims]);
  const outputs = useMemo(() => compileOutputs(summary, review.claims, questions), [summary, review, questions]);

  const [step,setStep]=useState(0);
  const [reply,setReply]=useState("");
  const [proposals,setProposals]=useState<Session["proposals"]>([]);
  const [ledger, setLedger] = useState<AuditEntry[]>([]);
  const session = useMemo<Session>(() => ({
    version: 1, source, claims, questions, summary, mode, hasDraft, audit: ledger,reply,proposals,
  }), [source, claims, questions, summary, mode, hasDraft, ledger,reply,proposals]);

  const latest = useRef(session);
  useEffect(() => { latest.current = session; }, [session]);

  // Validate the same redacted representation that autosave and export use.
  function fits(patch: Partial<Session>) {
    try {
      exportSessionJson({ ...latest.current, ...patch });
      return true;
    } catch {
      setAnalysisNotice("Draft limit reached. This change was not added. Export this draft before starting another.");
      return false;
    }
  }

  const invalidateDraftRequest = useCallback(() => {
    sourceVersion.current++;
    activeRequest.current?.abort();
    activeRequest.current = null;
  }, []);

  const restore = useCallback((saved: Session) => {
    invalidateDraftRequest();
    setSourceKey(k => k + 1);
    setComparison(null);
    setReply(saved.reply??"");setProposals(saved.proposals??[]);
    setSource(saved.source);
    setClaims(saved.claims);
    setQuestions(saved.questions);
    setSummary(saved.summary);
    setMode(saved.mode);
    setHasDraft(saved.hasDraft);
    setLedger(saved.audit);
    setEvidence(null);
    setAnalyzing(false);
    setAnalysisNotice("");
    setReviewVersion(v => v + 1);
  }, [invalidateDraftRequest]);

  function record(...entries: AuditEntry[]) {
    if (entries.length) setLedger(current => [...current, ...entries].slice(-10000));
  }

  function updateClaim(claim: VerifiedClaim) {
    const previous = review.claims.find(item => item.id === claim.id);
    const entries: AuditEntry[] = [];
    if (claim.approvalState === "approved" && previous?.approvalState !== "approved") {
      entries.push(audit("Quote Confirmed & Approved", claim.title));
    }
    if (previous?.approvalState === "approved" && claim.approvalState === "needs_reapproval") {
      entries.push(audit("Claim Edited (Approval Expired)", claim.title));
    }
    for (const fork of claim.implementationForks) {
      if (fork.selectedOption && previous?.implementationForks.find(f => f.id === fork.id)?.selectedOption !== fork.selectedOption) {
        entries.push(audit("Fork Option Selected", claim.title + " — " + fork.title + " option " + fork.selectedOption));
      }
    }
    const next = claims.some(item => item.id === claim.id)
      ? claims.map(item => item.id === claim.id ? claim : item)
      : [...claims, claim];
    if (!fits({claims:next, audit:[...ledger,...entries].slice(-10000)})) return;
    record(...entries);
    setClaims(next);
  }

  function changeSource(text: string, newProject = false) {
    const next = text.slice(0, 12_000).replace(/[\uD800-\uDBFF]$/u, "");
    if (next === source && !newProject) return;
    const clearReview = newProject || hasDraft || activeRequest.current !== null;
    invalidateDraftRequest();
    if (newProject) setLedger([]);
    const contacts = detectAndRedactPii(next).findings;
    const prior = newProject ? [] : detectAndRedactPii(source).findings;
    if (contacts.some(f => !prior.some(old => old.original === f.original))) {
      record(audit("PII Redacted", contacts.length + " private details masked in saved copies"));
    }
    if (!newProject) record(...claims.filter(c => c.approvalState === "approved")
      .map(c => audit("Claim Edited (Approval Expired)", c.title + " — source changed")));
    setComparison(null);
    setReply("");setProposals([]);
    setSource(next);
    setEvidence(null);
    setAnalysisNotice("");
    setAnalyzing(false);
    if (clearReview) {
      const samples = newProject ? sampleClaims(next).map(item => ({ ...item, ...claimEvidence(item, next) })) : [];
      setClaims(samples);
      if (samples.length) showEvidence(samples[0].id);
      setQuestions([]);
      setSummary("");
      setMode("manual");
      setHasDraft(samples.length > 0);
      setReviewVersion((version) => version + 1);
      return;
    }
    setClaims((current) => current.map((claim) => {
      const updated = editClaim(claim, inspectClaimEvidence(claim, next));
      // A change to the message can change the meaning of the same quote.
      return {
        ...updated,
        approvalState: claim.approvalState === "approved" ? "needs_reapproval" : updated.approvalState,
        meaningConfirmedByHuman: false,
      };
    }));
  }

  function resetWorkspace() {
    if (!clearAllLocalData(lastSavedRef.current)) {
      changeSource("", true);
      setSourceKey(k => k + 1);
      setAnalysisNotice("Workspace reset. Could not clear the saved draft. Allow browser storage and retry.");
      return;
    }
    invalidateDraftRequest();
    reset();
  }

  function showEvidence(id: string) {
    setEvidence((current) => ({ id, tick: (current?.tick ?? 0) + 1 }));
  }

  const selected = claims.find(({ id }) => id === evidence?.id);
  const activeEvidence = useMemo(() => evidence && selected?.quoteOffsets
    ? { offsets: selected.quoteOffsets, tick: evidence.tick, text: selected.evidenceSource ?? source }
    : null, [evidence, selected, source]);

  async function requestDraft(draft: DraftInput) {
    if (mode === "ai" || !draft.optIn || activeRequest.current) return;
    const version = sourceVersion.current;
    const controller = new AbortController();
    activeRequest.current = controller;
    const timer = setTimeout(() => controller.abort(), 30_000);
    setComparison(null);
    setStep(0);
    setAnalyzing(true);
    setAnalysisNotice("");
    try {
      queueMicrotask(()=>{if(version===sourceVersion.current)setStep(1)});
      const result = await analyze(draft, controller.signal,()=>{if(version===sourceVersion.current)setStep(2);});
      if (version !== sourceVersion.current) return;

      // Imported drafts can reuse model IDs, including IDs from earlier runs.
      const current = latest.current;
      const existing = new Map(current.claims.map(c => [c.title.trim().toLowerCase() + "\n" + c.exactQuote, c.id]));
      const ids = new Map<string,string>();
      const unique = result.claims.filter(c => {
        const key = c.title.trim().toLowerCase() + "\n" + c.exactQuote;
        const prior = existing.get(key);
        const id = prior ?? crypto.randomUUID();
        ids.set(c.id, id);
        existing.set(key, id);
        return !prior;
      });
      const remapIds = (taskIds: string[]) => taskIds.flatMap((id) => ids.get(id) ?? []);
      const importedClaims = unique.map((claim): VerifiedClaim => {
        const offsets = claim.quoteOffsets;
        return {
          ...claim,
          id: ids.get(claim.id)!,
          impactedTaskIds: remapIds(claim.impactedTaskIds),
          evidenceSource: draft.message,
          exactQuote: offsets ? draft.message.slice(offsets.start, offsets.end) : claim.exactQuote,
        };
      });
      const importedQuestions = result.questions.map((question) => ({
        ...question,
        id: crypto.randomUUID(),
        impactedTaskIds: remapIds(question.impactedTaskIds),
      }));
      const entry = audit("AI Draft Verified", importedClaims.length + " claims checked against the message");
      const next = {claims:[...current.claims, ...importedClaims], questions:[...current.questions, ...importedQuestions],
        summary:result.projectSummary, audit:[...current.audit,entry].slice(-10000)};
      if (!fits(next)) return;
      setClaims(next.claims);
      setQuestions(next.questions);
      record(entry);
      setComparison(result.beforeVerification);
      setSummary(result.projectSummary);
      setHasDraft(true);
      setMode("ai");
      setAnalysisNotice("AI draft added. Check the quotes and approve what belongs in the brief.");
    } catch (error) {
      if (version !== sourceVersion.current) return;
      setMode("manual");
      const message = controller.signal.aborted
        ? "AI analysis timed out. Retry Analyze with AI or select Add Claim."
        : error instanceof Error && error.name !== "SyntaxError" && error.name !== "TypeError"
          ? error.message
          : "Could not reach the AI service. Check your connection and retry, or select Add Claim.";
      setAnalysisNotice(message);
    } finally {
      clearTimeout(timer);
      if (version === sourceVersion.current) {
        activeRequest.current = null;
        setAnalyzing(false);
      }
    }
  }

  const project = sampleClientMessages.find(item => item.message === source);
  const heading = project ? project.title.split(" (")[0] : "Project workspace";

  const [area, setArea] = useState("intake");

  function navigate(id: string) {

    setArea(id);
    const element = document.getElementById(id);
    if (element instanceof HTMLDetailsElement) element.open = true;
    requestAnimationFrame(() => {
      element?.focus({preventScroll:true});
      if (id === "intake" && element) {
        element.scrollTop = 0;
        document.documentElement.scrollTop = 0;
        return;
      }
      element?.scrollIntoView?.({block:"start"});
    });
  }

  return (
    <>
      <header className="masthead">
        <div className="shell top">
          <button type="button" className="brand" onClick={()=>navigate("intake")}><Flight compact/>BriefReady</button>
          <nav aria-label="Project navigation">
            {([["intake","Workspace",LayoutGrid],["outputs","Outputs",Send],["history","Activity",History]] as const).map(([id,label,Icon]) =>
              <button type="button" key={id} aria-current={area===id?"location":undefined} onClick={()=>navigate(id)}><Icon size={16}/>{label}</button>)}
          </nav>
          <span className="mode"><span/>{mode === "manual" ? "Local Manual Mode" : "AI-Assisted Mode"}</span>
          <button type="button" aria-label="Reset / New Request" title="Clear the current draft and start a new request" className="button primary reset" onClick={()=>{resetWorkspace();navigate("intake")}}><Plus size={16}/>New request</button>
        </div>
      </header>
      <main className="shell main" onFocus={e=>{
        const section=e.target.closest("#history,#outputs,#review,#intake");
        if(section) setArea(section.id==="review"?"intake":section.id);
      }}>
        <section className="cover" aria-label="Current project">
          <Flight/>
          <h1>{heading}</h1>
          <p>{source.trim() ? "Check the source, resolve open questions and approve the work." : "Turn a client message into a clear, approved scope of work."}</p>
        </section>
        <div className="workspace">
          <SourcePane analyzed={mode === "ai"} key={"source-" + sourceKey} source={source} changeSource={changeSource} evidence={activeEvidence}
            step={step} cancel={()=>{invalidateDraftRequest();setAnalyzing(false);setMode("manual");setAnalysisNotice("Analysis cancelled. Add claims manually.");}} requestDraft={requestDraft} analyzing={analyzing} hasDraft={hasDraft} analysisNotice={analysisNotice} />
          <ReviewWorkspace loadSample={message=>{
            changeSource(message,true);
            setSourceKey(k=>k+1);
          }} session={session} changeReply={(text, items) => {
              if (!fits({reply: text, proposals: items})) return;
              setReply(text);
              setProposals(items);
            }}
            applyDecision={next => {
              const audit = next.audit.slice(-10000);
              if (!fits({claims: next.claims, questions: next.questions, audit, proposals: next.proposals})) return;
              setClaims(next.claims);
              setQuestions(next.questions);
              setLedger(audit);
              setProposals(next.proposals);
              setHasDraft(true);
              setEvidence(null);
            }}
            key={reviewVersion} source={source} claims={review.claims} report={readiness(review)} ranked={outputs.questions.items} selectedId={evidence?.id ?? null} showEvidence={showEvidence}
            addClaim={(claim) => {
              const entry = audit("Manual Claim Added", claim.title);
              if (!fits({claims:[...claims,claim],audit:[...ledger,entry].slice(-10000)})) return;
              record(entry);
              setClaims(current => [...current, claim]);
            }}
            updateClaim={updateClaim}
            addQuestion={(question) => {const next=[...questions,question]; if(fits({questions:next})) setQuestions(next);}}
            updateImpacts={(id, impactedTaskIds) => {
              const next = questions.map(question => question.id === id ? { ...question, impactedTaskIds } : question);
              if (fits({questions: next})) setQuestions(next);
            }}
          />
        </div>
        <CompiledOutput key={reviewVersion} outputs={outputs} ledger={ledger} comparison={comparison} />
        <footer className="storage">
          <div><ShieldCheck size={17}/> Local draft <span>Stored in this browser</span></div>
          <SessionControls lastSavedRef={lastSavedRef} session={session} restore={restore} reset={reset} />
        </footer>
      </main>
    </>
  );
}

export default function Home() {
  const [session, setSession] = useState(0);
  const reset = useCallback(() => setSession(id => id + 1), []);
  return <ErrorBoundary><BriefWorkspace key={session} reset={reset} /></ErrorBoundary>;
}
