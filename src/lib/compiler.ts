import { proposal, withConfirmations } from "./trust-gate";
import { isApproved, type RankedQuestion, type VerifiedClaim } from "./schemas";

function oneLine(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

function markdownText(text: string) {
  return oneLine(text).replace(/[\\`*_[\]<>~|]/g, "\\$&");
}

function section<T>(
  title: string,
  items: T[],
  markdownLine: (item: T, index: number) => string,
  whatsappLine: (item: T, index: number) => string,
) {
  return {
    items,
    markdown: [`## ${title}`, "", ...items.map((item, index) => markdownLine(item, index))].join("\n").trimEnd(),
    whatsapp: [`*${title}*`, ...items.map((item, index) => whatsappLine(item, index))].join("\n"),
  };
}

export function compileOutputs(
  projectSummary: string,
  claims: readonly VerifiedClaim[],
  questions: readonly Pick<RankedQuestion, "id" | "question" | "reason" | "impactedTaskIds">[],
) {
  const approved = claims.filter(isApproved);
  const confirmed = approved.filter((claim) => claim.category === "Confirmed");
  const confirmedItems = confirmed.map((claim) => ({
    claimId: claim.id,
    title: claim.title + claim.implementationForks.filter(f => !f.selectedOption)
      .map(f => " (" + f.title + " option not chosen)").join(""),
    detail: claim.detail,
    chosenOptions: claim.implementationForks.flatMap((fork) =>
      fork.selectedOption
        ? [{ forkId: fork.id, option: fork.selectedOption, ...fork.options[fork.selectedOption] }]
        : [],
    ),
  }));
  const exclusions = [
    ...approved.filter((claim) => claim.category === "Excluded").map((claim) => ({
      claimId: claim.id,
      title: claim.title,
      detail: claim.detail,
    })),
    ...confirmed.flatMap((claim) =>
      claim.implementationForks.filter((fork) => fork.selectedOption === "A").map((fork) => ({
        claimId: claim.id,
        title: `${fork.title} upgrade (Option B)`,
        detail: (fork.clientExcludedB ? "Client-confirmed exclusion" : proposal) + ". " + fork.options.B.detail,
      })),
    ),
  ];

  const brief = section(
    "Confirmed Project Brief",
    confirmedItems,
    ({ title, detail, chosenOptions }) => [
      `- **${markdownText(title)}** — ${markdownText(detail)}`,
      ...chosenOptions.map((choice) =>
        `  - Option ${choice.option}: ${markdownText(choice.title)} — ${markdownText(choice.detail)}`,
      ),
    ].join("\n"),
    ({ title, detail, chosenOptions }) => [
      `• ${oneLine(title)} — ${oneLine(detail)}`,
      ...chosenOptions.map((choice) =>
        `  Option ${choice.option}: ${oneLine(choice.title)} — ${oneLine(choice.detail)}`,
      ),
    ].join("\n"),
  );
  const checklist = section(
    "Deliverables Checklist",
    confirmedItems.map(({ claimId, title, chosenOptions }) => ({ claimId, title, chosenOptions })),
    ({ title, chosenOptions }) => [
      `- [ ] ${markdownText(title)}`,
      ...chosenOptions.map((choice) => `  - Option ${choice.option}: ${markdownText(choice.title)}`),
    ].join("\n"),
    ({ title, chosenOptions }) => [
      `☐ ${oneLine(title)}`,
      ...chosenOptions.map((choice) => `  Option ${choice.option}: ${oneLine(choice.title)}`),
    ].join("\n"),
  );
  const outOfScope = section(
    "Out of Scope / Exclusions",
    exclusions,
    ({ title, detail }) => `- **${markdownText(title)}** — ${markdownText(detail)}`,
    ({ title, detail }) => `• ${oneLine(title)} — ${oneLine(detail)}`,
  );
  const clientQuestions = section(
    "Prioritized Client Questions",
    withConfirmations(questions, claims),
    ({ question, priority }, index) => `${index + 1}. [${priority}] ${markdownText(question)}`,
    ({ question, priority }, index) => `${index + 1}. [${priority}] ${oneLine(question)}`,
  );

  const sections = [brief, checklist, outOfScope, clientQuestions];
  return {
    // The extracted summary has no approval state, so keep it outside the compiled copy.
    projectSummary,
    brief,
    checklist,
    exclusions: outOfScope,
    questions: clientQuestions,
    markdown: sections.map(({ markdown }) => markdown).join("\n\n"),
    whatsapp: sections.map(({ whatsapp }) => whatsapp).join("\n\n"),
  };
}
