import type { AuditEntry } from "@/lib/storage";

export function AuditLedger({ entries }: { entries: AuditEntry[] }) {
  return <details id="history" tabIndex={-1} className="ledger">
    <summary>Scope audit ledger ({entries.length})</summary>
    <p className="muted">Private review history. Imported entries come from the file and can be edited outside BriefReady.</p>
    <ol>{entries.map(({ timestamp, action, detail }, index) =>
      <li key={index}>
        <time dateTime={timestamp}>{new Date(timestamp).toLocaleString()}</time>
        <div><strong>{action}</strong>{detail && <p>{detail}</p>}</div>
      </li>
    )}</ol>
  </details>;
}
