import type { readiness } from "@/lib/readiness";

export function ReadinessBar({ report, select }: {
  report: ReturnType<typeof readiness>;
  select: (key: string, firstId: string) => void;
}) {
  if (!report.total) return null;
  return <section className="readiness" aria-label="Readiness">
    <div className="track" aria-hidden="true">
      {Array.from({length:Math.min(report.total,32)},(_,i) =>
        <i key={i} className={(i+1)*report.total <= report.resolved*Math.min(report.total,32) ? "resolved" : ""} />)}
    </div>
    <h3 aria-live="polite">{report.label}</h3>
    <p className="sr-only">Checks cover core details, claim approvals, quotes and scope options. Edit missing details when the client answers.</p>
    <div className="actions">{report.blockers.map(group =>
      <button className="button secondary small" data-group={group.key} key={group.key} onClick={() => select(group.key, group.ids[0])}>{group.label}</button>
    )}</div>
  </section>;
}
