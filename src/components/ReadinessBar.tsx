import type { readiness } from "@/lib/readiness";

export function ReadinessBar({ report, select }: {
  report: ReturnType<typeof readiness>;
  select: (key: string, firstId: string) => void;
}) {
  if (!report.total) return null;
  return <section className="inset stack" aria-label="Readiness">
    <h3 aria-live="polite">{report.label}</h3>
    <p className="muted">Checks cover core details, claim approvals, quotes and scope options. Edit missing details when the client answers.</p>
    <div className="actions">{report.blockers.map(group =>
      <button className="button secondary small" key={group.key} onClick={() => select(group.key, group.ids[0])}>{group.label}</button>
    )}</div>
  </section>;
}
