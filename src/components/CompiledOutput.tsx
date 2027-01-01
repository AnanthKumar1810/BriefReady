import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, Clipboard, Download, FileOutput } from "lucide-react";
import type { compileOutputs } from "@/lib/compiler";

const tabs = ["Project Brief", "Deliverables Checklist", "Out of Scope", "Client Message"] as const;
const emptyMessages = [
  "Approve a Confirmed claim to start your project brief.",
  "Approved Confirmed claims will appear as checklist items.",
  "Approve an Excluded claim or review a scope option to populate this section.",
  "Add a client question or approve a claim to prepare a message.",
];

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Some browsers only allow the legacy copy command in an embedded preview.
    }
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none";
  const focused = document.activeElement;
  document.body.appendChild(field);
  try {
    field.select();
    if (!document.execCommand("copy")) throw new Error("Clipboard unavailable");
  } finally {
    field.remove();
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  }
}

export function CompiledOutput({ outputs }: { outputs: ReturnType<typeof compileOutputs> }) {
  const [tab, setTab] = useState(0);
  const [format, setFormat] = useState<"whatsapp" | "email">("whatsapp");
  const [toast, setToast] = useState("");
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const sections = [outputs.brief, outputs.checklist, outputs.exclusions, outputs.questions];
  const clientSections = sections.filter(({ items }) => items.length > 0);
  const isMessage = tab === 3;
  const hasContent = isMessage ? clientSections.length > 0 : sections[tab].items.length > 0;
  const emailReady = clientSections.map(({ whatsapp }) =>
    whatsapp.replace(/^\*([^\n]+)\*/, "$1")).join("\n\n");
  const text = isMessage
    ? format === "whatsapp" ? clientSections.map(({ whatsapp }) => whatsapp).join("\n\n") : emailReady
    : sections[tab].markdown;
  const preview = isMessage ? text : sections[tab].whatsapp.split("\n").slice(1).join("\n");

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
    <section className="panel output" aria-labelledby="output-title">
      <div className="panel-heading spaced">
        <div className="panel-heading"><span className="section-icon"><FileOutput size={19} aria-hidden /></span><div><h2 id="output-title">Ready to share</h2><p>Approved scope and client questions, ready to copy.</p></div></div>
        <button className="button primary small" disabled={!hasContent} onClick={copy}>
          {toast === "Copied to clipboard" ? <Check size={16} aria-hidden /> : <Clipboard size={16} aria-hidden />} Copy
        </button>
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
        {hasContent ? <pre>{preview}</pre> : <p className="muted output-empty"><Download size={17} aria-hidden />{emptyMessages[tab]}</p>}
      </div>
      <div className="toast-region" role="status" aria-live="polite">{toast && <div className="toast">{toast}</div>}</div>
    </section>
  );
}
