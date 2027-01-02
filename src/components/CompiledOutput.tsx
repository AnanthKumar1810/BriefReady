import { ComparisonView } from "./ComparisonView";
import type { Comparison } from "./useDraftAnalysis";
import { AuditLedger } from "./AuditLedger";
import type { AuditEntry } from "@/lib/storage";
import { copyText } from "@/lib/clipboard";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, Clipboard, Download, FileOutput } from "lucide-react";
import type { compileOutputs } from "@/lib/compiler";

const tabs = ["Project Brief", "Deliverables Checklist", "Out of Scope", "Client Message", "Before & After Verification"] as const;
const emptyMessages = [
  "Approve a Confirmed claim to start your project brief.",
  "Verify a Confirmed claim and select Approve to add it to this checklist.",
  "Approve an Excluded claim or review a scope option to populate this section.",
  "Add a client question or approve a claim to prepare a message.",
];

export function CompiledOutput({ outputs, ledger, comparison }: { comparison: Comparison | null; ledger: AuditEntry[]; outputs: ReturnType<typeof compileOutputs> }) {
  const [tab, setTab] = useState(0);
  const [format, setFormat] = useState<"whatsapp" | "email">("whatsapp");
  const [toast, setToast] = useState("");
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const sections = [outputs.brief, outputs.checklist, outputs.exclusions, outputs.questions];
  const clientSections = sections.filter(({ items }) => items.length > 0);
  const isMessage = tab === 3;
  const comparing = tab === 4;
  const hasContent = comparing ? false : isMessage ? clientSections.length > 0 : sections[tab].items.length > 0;
  const emailReady = clientSections.map(({ whatsapp }) =>
    whatsapp.replace(/^\*([^\n]+)\*/, "$1")).join("\n\n");
  const text = comparing ? "" : isMessage
    ? format === "whatsapp" ? clientSections.map(({ whatsapp }) => whatsapp).join("\n\n") : emailReady
    : sections[tab].markdown;
  const preview = comparing || isMessage ? text : sections[tab].whatsapp.split("\n").slice(1).join("\n");

  useEffect(() => () => clearTimeout(timeout.current), []);

  function switchTab(index: number) {
    setTab(index);
    setToast("");
    clearTimeout(timeout.current);
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>) {
    const next = event.key === "ArrowRight" ? (tab + 1) % tabs.length
      : event.key === "ArrowLeft" ? (tab + tabs.length - 1) % tabs.length
        : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
    if (next === -1) return;
    event.preventDefault();
    switchTab(next);
    tabRefs.current[next]?.focus();
  }

  async function copy() {
    try {
      await copyText(text);
      setToast("Copied to clipboard");
    } catch {
      setToast("Clipboard unavailable. You can select and copy the text below.");
    }
    clearTimeout(timeout.current);
    timeout.current = setTimeout(() => setToast(""), 3000);
  }

  return (
    <section id="outputs" tabIndex={-1} className="panel output" aria-labelledby="output-title">
      <div className="panel-heading spaced">
        <div className="panel-heading"><span className="section-icon"><FileOutput size={19} aria-hidden /></span><div><h2 id="output-title" aria-label="Project outputs">Client outputs</h2><p>Check unresolved details before sharing approved scope.</p></div></div>
        <div className="actions">
        <button className="button secondary small" disabled={!clientSections.length} onClick={() => window.print()}>Print / Save Client PDF</button>
        <button className="button primary small" disabled={!hasContent} onClick={copy}>
          {toast === "Copied to clipboard" ? <Check className="copied" size={16} aria-hidden /> : <Clipboard size={16} aria-hidden />} Copy
        </button>
        </div>
      </div>
      <div className="output-tabs" role="tablist" aria-label="Compiled outputs">
        {tabs.map((title, index) => <button key={title} ref={(element) => { tabRefs.current[index] = element; }}
          type="button" role="tab" id={`output-tab-${index}`} aria-selected={index === tab}
          aria-controls="output-preview" tabIndex={index === tab ? 0 : -1}
          onClick={() => switchTab(index)} onKeyDown={moveTab}>{title}</button>)}
      </div>
      <div id="output-preview" role="tabpanel" aria-labelledby={`output-tab-${tab}`} tabIndex={0} className="output-preview">
        {isMessage && <div className="message-formats" role="group" aria-label="Message format">
          <button className="filter" aria-pressed={format === "whatsapp"} onClick={() => setFormat("whatsapp")}>WhatsApp</button>
          <button className="filter" aria-pressed={format === "email"} onClick={() => setFormat("email")}>Email</button>
        </div>}
        {comparing ? <ComparisonView summary={comparison} /> : hasContent ? <pre>{preview}</pre> : <p className="muted output-empty"><Download size={17} aria-hidden />{emptyMessages[tab]}</p>}
      </div>
      <AuditLedger entries={ledger} />
      <div className="client-print">
        <div className="print-title"><strong>Project scope</strong><span>BriefReady</span></div>
        <section>
          <h2>Confirmed Project Brief</h2>
          {!outputs.brief.items.length && <p>None listed.</p>}
          {outputs.brief.items.map(item => <div key={item.claimId}>
            <p><strong>{item.title}</strong>{item.detail && " — " + item.detail}</p>
            {item.chosenOptions.map(option => <p key={option.forkId}>Option {option.option} · {option.title} — {option.detail}</p>)}
          </div>)}
        </section>
        <section>
          <h2>Deliverables Checklist</h2>
          {!outputs.checklist.items.length && <p>None listed.</p>}
          {outputs.checklist.items.map(item => <p key={item.claimId}>☐ {item.title}
            {item.chosenOptions.map(option => <span key={option.forkId}> · {option.title}</span>)}
          </p>)}
        </section>
        <section>
          <h2>Proposed and Confirmed Exclusions</h2>
          {!outputs.exclusions.items.length && <p>None listed.</p>}
          {outputs.exclusions.items.map((item, index) => <p key={index}><strong>{item.title}</strong>{item.detail && " — " + item.detail}</p>)}
        </section>
        <section>
          <h2>Client Questions</h2>
          {!outputs.questions.items.length && <p>None listed.</p>}
          {outputs.questions.items.map(item => <p key={item.id}>{item.rank}. {item.question}</p>)}
        </section>
      </div>
      <div className="toast-region" role="status" aria-live="polite">{toast && <div className="toast">{toast}</div>}</div>
    </section>
  );
}
