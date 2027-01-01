import { useState, type FormEvent } from "react";
import { ListChecks, Plus } from "lucide-react";
import type { RankedQuestion, VerifiedClaim } from "@/lib/schemas";

export type DraftQuestion = Pick<RankedQuestion, "id" | "question" | "reason" | "impactedTaskIds">;

function TaskToggles({ claims, selected, toggle }: {
  claims: VerifiedClaim[]; selected: string[]; toggle: (ids: string[]) => void;
}) {
  return (
    <fieldset className="task-toggles">
      <legend>Impacted tasks</legend>
      {claims.length === 0 && <p className="muted">Add a claim to link it as a task.</p>}
      {claims.map((claim) => (
        <label className="check" key={claim.id}>
          <input type="checkbox" checked={selected.includes(claim.id)} onChange={(event) =>
            toggle(event.target.checked ? [...selected, claim.id] : selected.filter((id) => id !== claim.id))} />
          <span>{claim.title}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function QuestionsPanel({ claims, questions, addQuestion, updateImpacts }: {
  claims: VerifiedClaim[]; questions: RankedQuestion[];
  addQuestion: (draft: DraftQuestion) => void; updateImpacts: (id: string, impacts: string[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const question = String(data.get("question")).trim();
    if (!question) return setError("Enter a question for the client.");
    addQuestion({ id: crypto.randomUUID(), question, reason: String(data.get("reason")).trim(), impactedTaskIds: selected });
    close();
  }
  function close() {
    setAdding(false);
    setSelected([]);
    setError("");
  }

  return (
    <section className="questions" aria-labelledby="questions-title">
      <div className="section-line">
        <h3 id="questions-title"><ListChecks size={17} aria-hidden /> Client questions <span className="badge">{questions.length}</span></h3>
        {!adding && <button className="button secondary small" onClick={() => setAdding(true)}><Plus size={15} aria-hidden /> Add Question</button>}
      </div>
      {adding && (
        <form className="stack form" onSubmit={submit}>
          <label>Question<input autoFocus required name="question" maxLength={400} placeholder="e.g. Who will send the product photos?" /></label>
          <label>Why ask? <span className="muted">(optional)</span><input name="reason" maxLength={400} placeholder="What will this answer clarify?" /></label>
          <TaskToggles claims={claims} selected={selected} toggle={setSelected} />
          {error && <p className="warning-text" role="alert">{error}</p>}
          <div className="actions"><button className="button primary" type="submit">Save question</button><button className="button ghost" type="button" onClick={close}>Cancel</button></div>
        </form>
      )}
      {questions.length === 0 && !adding && <p className="muted">Add what you still need to ask the client. Questions that unblock more tasks rise to the top.</p>}
      {questions.length > 0 && <ol className="question-list">{questions.map((question) => (
        <li className="inset" key={question.id}>
          <div className="question-heading"><strong>{question.rank}. {question.question}</strong><span className={`badge ${question.priority === "High" ? "unclear" : ""}`}>{question.priority} · Unlocks {question.impactCount} {question.impactCount === 1 ? "task" : "tasks"}</span></div>
          {question.reason && <p className="muted">{question.reason}</p>}
          {!question.id.startsWith("confirm-") && <details><summary>Change impacted tasks</summary><TaskToggles claims={claims} selected={question.impactedTaskIds} toggle={(ids) => updateImpacts(question.id, ids)} /></details>}
        </li>
      ))}</ol>}
    </section>
  );
}
