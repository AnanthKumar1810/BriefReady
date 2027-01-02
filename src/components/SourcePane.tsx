import { exceedsRequestLimit } from "@/lib/api-body";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, MessageSquareText, LockKeyhole, ScanLine, Sparkles } from "lucide-react";
import { detectAndRedactPii, type FindingType } from "@/lib/redactor";
import { sampleClientMessages } from "@/lib/samples";
import type { QuoteOffsets } from "@/lib/schemas";
import type { DraftInput } from "./useDraftAnalysis";

const labels: Record<FindingType, string> = {
  phone: "Phone", email: "Email", upi: "UPI ID", api_key: "API key",
  budget: "Budget", bank_account: "Bank account",
};
const sampleLabels = ["Salon website", "Boutique shop", "Clinic redesign"];

type Props = {
  source: string;
  changeSource: (value: string, newProject?: boolean) => void;
  evidence: { text: string; offsets: QuoteOffsets; tick: number } | null;
  requestDraft: (draft: DraftInput) => void;
  analyzing: boolean;
  cancel:()=>void;
  step:number;
  analyzed: boolean;
  hasDraft: boolean;
  analysisNotice: string;
};

export function SourcePane({ source, changeSource, evidence, requestDraft, analyzing, cancel, step, hasDraft, analyzed, analysisNotice }: Props) {
  const [truncated, setTruncated] = useState(false);
  const [consent, setConsent] = useState(false);
  const [unmasked, setUnmasked] = useState<string[]>([]);
  const [activeSample, setActiveSample] = useState<string | null>(null);
  const findings = useMemo(() => detectAndRedactPii(source).findings, [source]);
  const preview = useMemo(() => {
    let text = source;
    for (const finding of [...findings].reverse()) {
      if (!unmasked.includes(finding.id)) {
        text = text.slice(0, finding.start) + finding.placeholder + text.slice(finding.end);
      }
    }
    return { message: text.trim() };
  }, [source, findings, unmasked]);
  const tooLarge = exceedsRequestLimit(JSON.stringify({ ...preview, optIn:true }));
  const validLength = !truncated && preview.message.length >= 10 && preview.message.length <= 12_000;
  const markRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (evidence) markRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [evidence]);

  function update(value: string, sample: string | null = null, replace = false) {
    setTruncated(value.length > 12_000);
    setActiveSample(sample);
    if (replace || source !== value || sample !== null) {
      setConsent(false);
      setUnmasked([]);
      changeSource(value, replace || sample !== null || !value);
    }
  }

  return (
    <section id="intake" tabIndex={-1} className="panel source-pane" aria-labelledby="source-title">
      <div className="panel-heading">
        <span className="section-icon"><MessageSquareText size={19} aria-hidden /></span>
        <div><h2 id="source-title">Client message</h2><p>Paste an email, chat or meeting notes.</p></div>
        <span className="counter">{source.length.toLocaleString("en-US")} / 12,000</span>
      </div>
      <label htmlFor="source-message" className="sr-only">Paste the client message</label>
      <textarea id="source-message" className="source-input" value={source}
        onPaste={event => {
          const { selectionStart, selectionEnd } = event.currentTarget;
          const text = event.clipboardData.getData("text/plain");
          if (source && text && selectionStart === 0 && selectionEnd === source.length) {
            event.preventDefault();
            update(text.replace(/\r\n?/g, "\n"), null, true);
          }
        }}
        placeholder="Paste your client’s request here…" onChange={(event) => update(event.target.value)} />
      <div className="source-meta">
        {!source.trim() && <button type="button" className="example" onClick={() => update(sampleClientMessages[0].message, sampleClientMessages[0].id)}>Try a sample<ArrowUpRight size={14}/></button>}
        <span>{source.length === 12000 ? "Character limit reached" : hasDraft ? "Changing the message clears this review" : "Saved drafts mask detected contacts."}</span></div>
      {truncated && <p className="warning-text" role="alert">The end of your message was cut off. Please shorten your message before sending.</p>}
      {source.trim() && <div className="sample-row">
        {sampleClientMessages.map((sample, index) => (
          <button type="button" key={sample.id} className="button sample" aria-pressed={activeSample === sample.id || sample.message === source} onClick={() => update(sample.message, sample.id)}>
            {sampleLabels[index]}<ArrowUpRight size={13} aria-hidden />
          </button>
        ))}
      </div>}
      {evidence && (
        <section className="inset evidence" aria-label="Source evidence">
          <h3><ScanLine size={16} aria-hidden /> Source evidence</h3>
          <div className="evidence-text" tabIndex={0}>
            {evidence.text.slice(0, evidence.offsets.start)}
            <mark key={evidence.tick} ref={markRef}>{evidence.text.slice(evidence.offsets.start, evidence.offsets.end)}</mark>
            {evidence.text.slice(evidence.offsets.end)}
          </div>
        </section>
      )}
      <section className="inset redaction" aria-labelledby="privacy-title">
        <div className="privacy-header"><h3 id="privacy-title"><LockKeyhole size={16} aria-hidden /> Privacy check</h3><span className="badge">{findings.filter(f => !unmasked.includes(f.id)).length} masked locally</span></div>
        <p className="muted">{findings.length ? "Choose which detected details to mask in the draft preview." : source.trim() ? "No phone numbers, emails, UPI IDs, or keys detected." : "Paste a message to check for private details."}</p>
        {findings.length > 0 && (
          <>
            <div className="findings">
              {findings.map((finding) => (
                <label className="check finding" key={finding.id}>
                  <input type="checkbox" checked={!unmasked.includes(finding.id)}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setConsent(false);
                      setUnmasked((current) => checked ? current.filter((id) => id !== finding.id) : [...current, finding.id]);
                    }} />
                  <span><strong>{labels[finding.type]}</strong> {finding.original}</span>
                </label>
              ))}
            </div>
            <details className="redacted-preview"><summary>View text prepared for AI</summary><pre>{preview.message}</pre></details>
          </>
        )}
        <div className="ai-controls">
          <div id="provider-privacy"><ProviderNotice /></div>
          <label className="check consent"><input type="checkbox" aria-describedby="provider-privacy" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>Send redacted message for AI draft analysis</span>
          </label>
          {unmasked.length > 0 && <p className="warning-text">Unchecked details will be included if you send this message.</p>}
          {tooLarge && <p role="alert">The redacted request exceeds 32 KB. Shorten it or continue manually.</p>}
          <div className="actions">
          <button className={source.trim() ? "button primary" : "button secondary"} aria-describedby="analysis-hint" aria-label={analyzing ? "Analyzing message…" : "Analyze with AI"} disabled={analyzed || tooLarge || !consent || !validLength || analyzing} aria-busy={analyzing}
            onClick={() => requestDraft({ ...preview, optIn: consent })}>
            <Sparkles size={15} aria-hidden /> {analyzing ? "Analyzing message…" : "Analyze with AI"}
          </button>
          {!analyzing && <button className="button secondary" onClick={() => {
            document.getElementById("review-scope")?.click();
            requestAnimationFrame(() => {
              document.getElementById("add-claim")?.click();
              document.querySelector<HTMLInputElement>('.review-pane input[name="title"]')?.focus();
            });
          }}>Tag Manually (Offline)</button>}
          </div>
          {analyzing && <Progress step={step} cancel={cancel}/>}
          <p id="analysis-hint" className="muted ai-note" role="status">{analyzing ? "Drafting claims and checking quotes. This can take a few seconds." : analysisNotice ||
            (preview.message.length > 12000 ? "Shorten the redacted message to 12,000 characters or fewer." :
              truncated ? "Edit the message to enable AI analysis." : !validLength ? "Paste at least 10 characters or try a sample." : !consent ? "Check the consent box to analyze with AI, or tag manually." : "You can add claims and questions manually at any time.")}</p>
        </div>
      </section>
    </section>
  );
}

export function ProviderNotice(){return <>
          <p>Gemini may use submissions for training and human review. Keep confidential work in Manual Mode.</p>
          <details><summary>Data handling and privacy</summary>
          <p className="muted" >
            The hosted app uses Gemini. Its billing tier is unverified. Under unpaid terms, Google may use prompts and responses to improve products and people may review them.
            {" "}<a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer">Gemini data terms</a> vary by region.
            Use sample text or stay in Manual Mode for sensitive work. Remove personal and confidential details before sending.
          </p>
          <p className="muted">BriefReady does not save messages on the server. Drafts stay in this browser until wiped or reset. On deployments configured for OpenAI, API data is excluded from training by default and abuse logs may be kept for up to 30 days by default.</p>
</details></>}

export function Progress({step,cancel}:{step:number;cancel:()=>void}){
  return <div role="status"><ol>{["Redacting PII","Sending redacted draft","Verifying quotes & flags"].map((s,i)=>
    <li key={s} aria-current={step===i?"step":undefined}>{i<step?"✓ ":""}{s}</li>)}</ol>
    <button type="button" className="button ghost" onClick={cancel}>Cancel &amp; Tag Manually</button></div>;
}
