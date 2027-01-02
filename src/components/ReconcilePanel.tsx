import { exceedsRequestLimit } from "@/lib/api-body";
import { useEffect, useRef, useState } from "react";
import { acceptDiffProposal, blocked, createManualTurn2Diff, rejectDiffProposal } from "@/lib/reconcile";
import { snapshot } from "@/lib/reconcile-gate";
import { reviewDetails, withConfirmations } from "@/lib/trust-gate";
import { detectAndRedactPii } from "@/lib/redactor";
import { sampleClientMessages } from "@/lib/samples";
import { ClaimCategorySchema, DiffActionSchema, type VerifiedDiffProposal as Proposal } from "@/lib/schemas";
import type { Session } from "@/lib/storage";
import { Progress, ProviderNotice } from "./SourcePane";
import { warningLabels } from "./ClaimCard";

export type ReplyProps = {
  session: Session;
  changeReply: (text: string, items: Proposal[]) => void;
  applyDecision: (next: Session) => void;
};
const labels = {
  resolve_claim: "Resolves Missing",
  resolve_fork: "Locks Fork Option",
  supersede_or_conflict: "Turn-1 vs. Turn-2 Conflict",
  new_claim: "New from Reply",
  resolve_question: "Answers Question",
};
const mask = (text: string, financial = false) => detectAndRedactPii(text, { financial }).redactedText.trim();

export function ReconcilePanel({ session, changeReply, applyDecision }: ReplyProps) {
  const { reply = "", proposals = [] } = session;
  const [raw, setRaw] = useState(reply);
  const [financial, setFinancial] = useState(false);
  const [consent, setConsent] = useState(false);
  const [manual, setManual] = useState(false);
  const [step, setStep] = useState(-1);
  const [notice, setNotice] = useState("");
  const [active, setActive] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [action, setAction] = useState<Proposal["action"]>("resolve_claim");
  const request = useRef<AbortController | null>(null);
  const evidence = useRef<HTMLPreElement>(null);
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    [],
  );
  const claims = reviewDetails(session.source, session.claims).claims;
  const questions = withConfirmations(session.questions, claims);
  const sample = sampleClientMessages.find(
    (s) => s.message === session.source || mask(s.message) === session.source,
  );
  const focus = proposals.find((p) => p.id === active)?.offsets;
  const busy = step >= 0;
  const count = (state: Proposal["decisionState"]) => proposals.filter((p) => p.decisionState === state).length;
  const locked = busy || count("accepted") > 0;
  function update(text: string, hide = financial) {
    setRaw(text);
    setFinancial(hide);
    setConsent(false);
    setChecked([]);
    setActive("");
    setNotice("");
    changeReply(detectAndRedactPii(text, { financial: hide }).redactedText.trim(), []);
  }
  function cancel() {
    request.current?.abort();
    request.current = null;
    setStep(-1);
    setManual(true);
    setNotice("Comparison cancelled. Continue in Manual Mode.");
  }
  async function compare() {
    if (!consent || locked || request.current || proposals.length) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => {
      if (request.current === controller) {
        cancel();
        setNotice("Comparison timed out. Continue in Manual Mode.");
      }
    }, 30000);
    setStep(0);
    setNotice("");
    try {
      const turn1Claims = claims.map((c) => ({
        id: c.id,
        ...snapshot(c),
        title: mask(c.title, financial),
        detail: mask(c.detail, financial),
      }));
      const turn1Questions = questions.map((q) => ({ id: q.id, question: mask(q.question, financial) }));
      await new Promise((r) => setTimeout(r, 0));
      if (controller.signal.aborted) return;
      const body = JSON.stringify({ replyMessage: reply, turn1Claims, turn1Questions, optIn: true });
      if (exceedsRequestLimit(body)) {
        setManual(true);
        setNotice("The reply and project details exceed 32 KB. Shorten the reply or continue manually.");
        return;
      }
      setStep(1);
      const response = await fetch("/api/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body,
      });
      if (controller.signal.aborted) return;
      setStep(2);
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !Array.isArray(data.proposals)) throw Error();
      changeReply(
        reply,
        data.proposals.map((p: Proposal) => {
          const target = claims.find((c) => c.id === p.targetClaimId);
          return { ...p, beforeSnapshot: target ? snapshot(target) : null };
        }),
      );
      setNotice(data.replySummary || 'Review the proposed changes.');
      setManual(!data.proposals.length);
    } catch {
      if (!controller.signal.aborted) {
        setManual(true);
        setNotice("AI comparison unavailable. Your reply is here. Continue in Manual Mode.");
      }
    } finally {
      clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setStep(-1);
      }
    }
  }
  const fork = action === "resolve_fork",
    question = action === "resolve_question";
  return (
    <div className="stack reply-panel">
      <h2 id="review-title">Reconcile Reply (Turn 2)</h2>
      <p>
        Compare the client’s reply with your existing scope. Your approvals stay intact until you accept a change.
      </p>
      {sample && (
        <button className="button sample" disabled={locked} onClick={() => update(sample.sampleReply)}>
          Try matching client reply
        </button>
      )}
      <label>
        Client reply
        <textarea
          id="client-reply"
          rows={5}
          disabled={locked}
          maxLength={12000}
          value={raw}
          onChange={(e) => update(e.target.value)}
        />
      </label>
      {locked && !busy && <p>Reply locked to keep accepted evidence intact. You can still add manual updates.</p>}
      <label className="check">
        <input
          type="checkbox"
          disabled={locked}
          checked={financial}
          onChange={(e) => update(raw, e.target.checked)}
        />
        Also mask budget and bank details
      </label>
      <strong>Redacted reply · {reply.length} characters</strong>
      <pre ref={evidence}>
        {focus ? (
          <>
            {reply.slice(0, focus.start)}
            <mark>{reply.slice(focus.start, focus.end)}</mark>
            {reply.slice(focus.end)}
          </>
        ) : (
          reply || "Your masked reply will appear here."
        )}
      </pre>
      <div className="privacy-copy"><ProviderNotice /></div>
      <label className="check">
        <input
          type="checkbox"
          disabled={locked}
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        Send the redacted reply and masked scope and questions to Gemini for comparison
      </label>
      <div className="actions">
        <button
          className="button primary"
          disabled={!consent || locked || !!proposals.length || reply.length < 10 || reply.length > 12000}
          onClick={compare}
        >
          Compare Reply with AI
        </button>
        <button className="button ghost" disabled={busy} onClick={() => setManual(!manual)}>
          Reconcile Manually (Offline)
        </button>
      </div>
      {busy && <Progress step={step} cancel={cancel} />}
      <p role="status">{notice}</p>
      {manual && (
        <form
          className="stack inset"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            const value = (k: string) => String(data.get(k) ?? "").trim();
            const target = claims.find((c) => c.id === value("claim"));
            try {
              const p = createManualTurn2Diff(session, {
                id: crypto.randomUUID(),
                action,
                targetClaimId: target?.id ?? null,
                targetQuestionId: value("question") || null,
                proposedForkOption: fork ? (value("option") === "B" ? "B" : "A") : null,
                proposedTitle: value("title") || target?.title.slice(0, 160) || "Client answer",
                proposedDetail: value("detail") || value("quote"),
                exactQuote: value("quote"),
                proposedCategory: ClaimCategorySchema.parse(value("category")),
                rationale: "Manual update from client reply",
              });
              changeReply(reply, [...proposals, p]);
              setNotice("Update added for review.");
              form.reset();
              setAction("resolve_claim");
            } catch {
              setNotice("Choose a matching item and paste a quote from the masked reply.");
            }
          }}
        >
          <label>
            Update type
            <select value={action} onChange={(e) => setAction(DiffActionSchema.parse(e.target.value))}>
              {DiffActionSchema.options.map((a) => (
                <option value={a} key={a}>
                  {labels[a]}
                </option>
              ))}
            </select>
          </label>
          {question ? (
            <label>
              Question
              <select required name="question">
                {questions.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.question}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            action !== "new_claim" && (
              <label>
                Item
                <select required name="claim">
                  {claims
                    .filter((c) => !fork || c.implementationForks.length === 1)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                </select>
              </label>
            )
          )}
          {fork ? (
            <label>
              Choose option
              <select name="option">
                <option>A</option>
                <option>B</option>
              </select>
            </label>
          ) : (
            !question && (
              <>
                <label>
                  Updated title
                  <input name="title" required={action === "new_claim"} maxLength={160} />
                </label>
                <label>
                  Details
                  <input name="detail" maxLength={500} />
                </label>
              </>
            )
          )}
          <label>
            Category
            <select name="category">
              {ClaimCategorySchema.options.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Quote from redacted reply
            <textarea required name="quote" maxLength={400} />
          </label>
          <button type="submit" className="button primary" disabled={busy || !reply || proposals.length >= 30}>
            Add update for review
          </button>
        </form>
      )}
      <strong className="diff-count" aria-live="polite">
        Pending diffs {count("pending")} · Accepted {count("accepted")} · Rejected {count("rejected")}
      </strong>
      {proposals.map((p) => {
        const before = p.beforeSnapshot,
          verified = checked.includes(p.id);
        return (
          <article className="claim-card stack" data-tone={p.action === "supersede_or_conflict" ? "Excluded" : p.proposedCategory} key={p.id}>
            <strong className="badge">
              {labels[p.action]} · {p.decisionState}
            </strong>
            <div className="diff">
            {before && (
              <p className="before">
                Before (Turn 1) · {before.category} · {before.title} {before.detail} {before.selectedForkOption}
              </p>
            )}
            {p.targetQuestionId && <p>{[...session.questions, ...questions].find((q) => q.id === p.targetQuestionId)?.question}</p>}
            <p className="after">
              After (Turn 2) · {p.proposedCategory} ·{" "}
              {p.proposedForkOption && before ? (
                <>
                  {before.title} · Option {p.proposedForkOption} ·{" "}
                  {
                    claims.find((c) => c.id === p.targetClaimId)?.implementationForks[0]?.options[
                      p.proposedForkOption
                    ].detail
                  }
                </>
              ) : (
                <>
                  {p.proposedTitle} {p.proposedDetail}
                </>
              )}
            </p>
            </div>
            <p className="muted">{p.rationale}</p>
            <button
              className="quote-pill"
              disabled={!p.offsets}
              onClick={() => {
                setActive(p.id);
                requestAnimationFrame(() =>
                  evidence.current?.querySelector("mark")?.scrollIntoView?.({ block: "center" }),
                );
              }}
            >
              {p.exactQuote || "No quote"}
            </button>
            {p.flags.map((f) => (
              <span className="warning-text" key={f}>
                {warningLabels[f]}
              </span>
            ))}
            {p.decisionState === "pending" && (
              <>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={verified}
                    onChange={() => setChecked(verified ? checked.filter((x) => x !== p.id) : [...checked, p.id])}
                  />
                  I verified this reply quote supports this update
                </label>
                <div className="actions">
                  <button
                    className="button primary"
                    disabled={!verified || blocked(p)}
                    onClick={() => {
                      const next = acceptDiffProposal(session, p.id, verified);
                      if (next === session)
                        setNotice("Target changed or unavailable. Review it and add a fresh update.");
                      else applyDecision(next);
                    }}
                  >
                    Accept
                  </button>
                  <button
                    className="button ghost danger"
                    onClick={() => applyDecision(rejectDiffProposal(session, p.id))}
                  >
                    Reject
                  </button>
                </div>
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}
