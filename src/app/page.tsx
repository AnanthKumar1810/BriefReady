"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardCheck, RotateCcw, ShieldCheck } from "lucide-react";
import { SourcePane } from "@/components/SourcePane";
import { ReviewWorkspace } from "@/components/ReviewWorkspace";
import { CompiledOutput } from "@/components/CompiledOutput";
import type { DraftQuestion } from "@/components/QuestionsPanel";
import { useDraftAnalysis, type DraftInput } from "@/components/useDraftAnalysis";
import { compileOutputs } from "@/lib/compiler";
import { editClaim, type VerifiedClaim } from "@/lib/schemas";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { claimEvidence } from "@/components/ClaimCard";
import { sampleClaims } from "@/lib/samples";
import { readiness } from "@/lib/readiness";
import { inspectClaimEvidence, reviewDetails } from "@/lib/trust-gate";

function BriefWorkspace({ reset }: { reset: () => void }) {
  const [source, setSource] = useState("");
  const [claims, setClaims] = useState<VerifiedClaim[]>([]);
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [evidence, setEvidence] = useState<{ id: string; tick: number } | null>(null);
  const [mode, setMode] = useState<"manual" | "ai">("manual");
  const [summary, setSummary] = useState("");
  const [analysisNotice, setAnalysisNotice] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [reviewVersion, setReviewVersion] = useState(0);
  const sourceVersion = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => {
    sourceVersion.current++;
    activeRequest.current?.abort();
  }, []);
  const { analyze } = useDraftAnalysis();
  const review = useMemo(() => reviewDetails(source, claims), [source, claims]);
  const outputs = useMemo(() => compileOutputs(summary, review.claims, questions), [summary, review, questions]);

  function invalidateDraftRequest() {
    sourceVersion.current++;
    activeRequest.current?.abort();
    activeRequest.current = null;
  }

  function changeSource(text: string, newProject = false) {
    const next = text.slice(0, 12_000).replace(/[\uD800-\uDBFF]$/u, "");
    if (next === source && !newProject) return;
    const clearReview = newProject || hasDraft || activeRequest.current !== null;
    invalidateDraftRequest();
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

  function showEvidence(id: string) {
    setEvidence((current) => ({ id, tick: (current?.tick ?? 0) + 1 }));
  }

  const offsets = claims.find(({ id }) => id === evidence?.id)?.quoteOffsets;
  const activeEvidence = useMemo(() => evidence && offsets ? { offsets, tick: evidence.tick } : null, [evidence, offsets]);

  async function requestDraft(draft: DraftInput) {
    if (!draft.optIn || activeRequest.current) return;
    const version = sourceVersion.current;
    const controller = new AbortController();
    activeRequest.current = controller;
    const timer = setTimeout(() => controller.abort(), 12_000);
    setAnalyzing(true);
    setAnalysisNotice("");
    try {
      const result = await analyze(draft, controller.signal);
      if (version !== sourceVersion.current) return;

      // Imported drafts can reuse model IDs, including IDs from earlier runs.
      const ids = new Map(result.claims.map(({ id }) => [id, crypto.randomUUID()]));
      const remapIds = (taskIds: string[]) => taskIds.flatMap((id) => ids.get(id) ?? []);
      const importedClaims = result.claims.map((claim): VerifiedClaim => {
        const offsets = claim.quoteOffsets ? draft.toSourceOffsets(claim.quoteOffsets) : null;
        return {
          ...claim,
          id: ids.get(claim.id)!,
          impactedTaskIds: remapIds(claim.impactedTaskIds),
          exactQuote: offsets ? source.slice(offsets.start, offsets.end) : claim.exactQuote,
          quoteOffsets: offsets,
          trustEvidence: claim.trustEvidence?.flatMap((entry) => {
            const original = draft.toSourceOffsets(entry.offsets);
            return original ? [{ ...entry, offsets: original }] : [];
          }),
        };
      });
      const importedQuestions = result.questions.map((question) => ({
        ...question,
        id: crypto.randomUUID(),
        impactedTaskIds: remapIds(question.impactedTaskIds),
      }));
      setClaims((current) => [...current, ...importedClaims]);
      setQuestions((current) => [...current, ...importedQuestions]);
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

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-inner">
          <div className="brand"><span className="brand-icon"><ClipboardCheck size={22} aria-hidden /></span>BriefReady</div>
          <div className="topbar-actions">
            <span className="mode"><span className="mode-dot" />{mode === "manual" ? "Local Manual Mode" : "AI-Assisted Mode"}</span>
            <button className="button ghost reset" onClick={() => { invalidateDraftRequest(); reset(); }}><RotateCcw size={15} aria-hidden /> Reset / New Request</button>
          </div>
        </div>
      </header>
      <main className="shell main">
        <section className="intro" aria-labelledby="workspace-title">
          <div>
            <h1 id="workspace-title">From client message to <span>clear scope.</span></h1>
            <p>Review what your client asked for, then turn approved scope into a brief you can share.</p>
          </div>
          <span className="privacy-note"><ShieldCheck size={17} aria-hidden /> Manual work stays in this browser</span>
        </section>
        <div className="workspace">
          <SourcePane source={source} changeSource={changeSource} evidence={activeEvidence}
            requestDraft={requestDraft} analyzing={analyzing} hasDraft={hasDraft} analysisNotice={analysisNotice} />
          <ReviewWorkspace key={reviewVersion} source={source} claims={review.claims} report={readiness(review)} ranked={outputs.questions.items} selectedId={evidence?.id ?? null} showEvidence={showEvidence}
            addClaim={(claim) => setClaims((current) => [...current, claim])}
            updateClaim={(claim) => setClaims((current) => current.some(item => item.id === claim.id)
              ? current.map(item => item.id === claim.id ? claim : item)
              : [...current, claim])}
            addQuestion={(question) => setQuestions((current) => [...current, question])}
            updateImpacts={(id, impactedTaskIds) => setQuestions((current) =>
              current.map((question) => question.id === id ? { ...question, impactedTaskIds } : question))}
          />
        </div>
        <CompiledOutput key={reviewVersion} outputs={outputs} />
      </main>
    </>
  );
}

export default function Home() {
  const [session, setSession] = useState(0);
  return <ErrorBoundary><BriefWorkspace key={session} reset={() => setSession((id) => id + 1)} /></ErrorBoundary>;
}
