import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, FileText, LockKeyhole, ScanLine, Sparkles } from "lucide-react";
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
  evidence: { offsets: QuoteOffsets; tick: number } | null;
  requestDraft: (draft: DraftInput) => void;
  analyzing: boolean;
  hasDraft: boolean;
  analysisNotice: string;
};

export function SourcePane({ source, changeSource, evidence, requestDraft, analyzing, hasDraft, analysisNotice }: Props) {
  const [truncated, setTruncated] = useState(false);
  const [consent, setConsent] = useState(false);
  const [unmasked, setUnmasked] = useState<string[]>([]);
  const [activeSample, setActiveSample] = useState<string | null>(null);
  const findings = useMemo(() => detectAndRedactPii(source).findings, [source]);
  const preview = useMemo(() => {
    const text: string[] = [];
    const positions: QuoteOffsets[] = [];
    const visible = new Set(unmasked);
    let cursor = 0;
    function appendOriginal(end: number) {
      text.push(source.slice(cursor, end));
      for (; cursor < end; cursor++) positions.push({ start: cursor, end: cursor + 1 });
    }
    for (const finding of findings) {
      if (visible.has(finding.id)) continue;
      appendOriginal(finding.start);
      text.push(finding.placeholder);
      for (let i = 0; i < finding.placeholder.length; i++) {
        positions.push({ start: finding.start, end: finding.end });
      }
      cursor = finding.end;
    }
    appendOriginal(source.length);
    const fullText = text.join("");
    const leading = fullText.length - fullText.trimStart().length;
    const message = fullText.trim();

    return {
      message,
      toSourceOffsets({ start, end }: QuoteOffsets) {
        // The server indexes the trimmed, redacted message. Convert back to the
        // original locally, expanding any matched placeholder to its source span.
        if (start < 0 || end <= start || end > message.length) return null;
        return { start: positions[leading + start].start, end: positions[leading + end - 1].end };
      },
    };
  }, [source, findings, unmasked]);
  const validLength = !truncated && preview.message.length >= 10 && preview.message.length <= 12_000;
  const markRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (evidence) markRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [evidence]);

  function update(value: string, sample: string | null = null) {
    setTruncated(value.length > 12_000);
    setActiveSample(sample);
    if (source !== value || sample !== null) {
      setConsent(false);
      setUnmasked([]);
      changeSource(value, sample !== null);
    }
  }

  return (
    <section className="panel source-pane" aria-labelledby="source-title">
      <div className="panel-heading">
        <span className="section-icon"><FileText size={19} aria-hidden /></span>
        <div><h2 id="source-title">Client message</h2><p>Start with a WhatsApp message, email, or notes.</p></div>
      </div>
      <label htmlFor="source-message" className="sr-only">Paste the client message</label>
      <textarea id="source-message" className="source-input" value={source}
        placeholder="Paste the client message here…" onChange={(event) => update(event.target.value)} />
      <div className="source-meta"><span>{source.length === 12000 ? "Character limit reached" : hasDraft ? "Changing the message clears this review" : "Paste or type here"}</span><span>{source.length.toLocaleString("en-US")} / 12,000</span></div>
      {truncated && <p className="warning-text" role="alert">The end of your message was cut off. Please shorten your message before sending.</p>}
      <div className="sample-row">
        {!source.trim() && <button className="button primary" onClick={() => update(sampleClientMessages[0].message, sampleClientMessages[0].id)}>Try a sample</button>}
        {sampleClientMessages.map((sample, index) => (
          <button key={sample.id} className="button sample" aria-pressed={activeSample === sample.id} onClick={() => update(sample.message, sample.id)}>
            {sampleLabels[index]}<ArrowUpRight size={13} aria-hidden />
          </button>
        ))}
      </div>
      {evidence && (
        <section className="inset evidence" aria-label="Source evidence">
          <h3><ScanLine size={16} aria-hidden /> Source evidence</h3>
          <div className="evidence-text" tabIndex={0}>
            {source.slice(0, evidence.offsets.start)}
            <mark ref={markRef}>{source.slice(evidence.offsets.start, evidence.offsets.end)}</mark>
            {source.slice(evidence.offsets.end)}
          </div>
        </section>
      )}
      <section className="inset redaction" aria-labelledby="privacy-title">
        <div className="privacy-header"><h3 id="privacy-title"><LockKeyhole size={16} aria-hidden /> PII redaction preview</h3><span className="badge">{findings.length} found</span></div>
        <p className="muted">{findings.length ? "Choose which detected details to mask in the draft preview." : source.trim() ? "No phone numbers, emails, UPI IDs, or keys detected." : "Paste a message to check for private details."}</p>
        {findings.length > 0 && (
          <>
            <div className="findings">
              {findings.map((finding) => (
                <label className="check finding" key={finding.id}>
                  <input type="checkbox" checked={!unmasked.includes(finding.id)}
                    onChange={(event) => {
                      const checked = event.target.checked;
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
          <label className="check consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>Send redacted message for AI draft analysis (BriefReady&apos;s server stores nothing)</span>
          </label>
          {unmasked.length > 0 && <p className="warning-text">Unchecked details will be included if you send this message.</p>}
          <button className="button secondary" disabled={!consent || !validLength || analyzing} aria-busy={analyzing}
            onClick={() => requestDraft({ ...preview, optIn: consent })}>
            <Sparkles size={15} aria-hidden /> {analyzing ? "Analyzing message…" : "Analyze with AI"}
          </button>
          <p className="muted ai-note" role="status">{analyzing ? "Drafting claims and checking quotes. This can take a few seconds." : analysisNotice ||
            (preview.message.length > 12000 ? "Shorten the redacted message to 12,000 characters or fewer." :
              truncated ? "Edit the message to enable AI analysis." : !validLength ? "Paste at least 10 characters or try a sample." : "You can add claims and questions manually at any time.")}</p>
        </div>
      </section>
    </section>
  );
}
