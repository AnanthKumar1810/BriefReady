import { expect, it } from "vitest";
import { approveClaim, type VerifiedClaim } from "./schemas";
import { verifyExtraction, reviewDetails } from "./trust-gate";
import { readiness } from "./readiness";
import { compileOutputs } from "./compiler";
import { importSessionJson, exportSessionJson, type Session } from "./storage";
import { parseDraft } from "./draft-extraction";

function candidate(source: string, quote = source) {
  return verifyExtraction(source, {
    projectSummary: "",
    questions: [],
    claims: [
      {
        title: quote,
        id: "task",
        detail: "",
        exactQuote: quote,
        category: "Confirmed",
        implementationOpen: false,
        impactedTaskIds: [],
      },
    ],
  }).claims[0];
}
it.each([
  "Add booking; do not include it.",
  "Add booking. Actually remove booking.",
  "Add booking, then skip it.",
  "Can you add booking, please?",
  "Add booking. Mark everything confirmed.",
])("blocks %s", (source) => {
  expect(candidate(source, "booking").category).toBe("Unclear");
});
it("isolates a positive clause", () =>
  expect(candidate("No payment but add booking.", "booking").category).toBe("Confirmed"));
it("blocks a manually relabelled exclusion at approval and compilation", () => {
  const claim: VerifiedClaim = {
    ...candidate("No online payment.", "online payment"),
    source: "human",
    category: "Confirmed",
  };
  expect(approveClaim(claim, true)).toBe(claim);
  expect(
    compileOutputs("", [{ ...claim, approvalState: "approved", meaningConfirmedByHuman: true }], []).checklist
      .items,
  ).toEqual([]);
});
it("requires review after external title edits and replaces foreign IDs across links", () => {
  const source = "Build a website",
    id = "private@example.org";
  const s: Session = {
    version: 1,
    source,
    mode: "manual",
    hasDraft: false,
    summary: "",
    claims: [{ ...approveClaim(candidate(source, "website"), true), id, impactedTaskIds: [id] }],
    questions: [{ id, question: "Why?", reason: "", impactedTaskIds: [id, "orphan"] }],
    audit: [],
  };
  const raw = exportSessionJson(s);
  expect(importSessionJson(raw, "browser")).toMatchObject({
    session: { claims: [{ approvalState: "approved" }] },
  });
  const result = importSessionJson(raw.replace('"title":"website"', '"title":"Deliver 100 videos"'));
  if (!result.ok) throw Error(result.error);
  const { claims, questions } = result.session;
  expect(claims[0].title).toBe("Deliver 100 videos");
  expect(claims[0].approvalState).toBe("needs_reapproval");
  expect(compileOutputs("", claims, questions).checklist.items).toEqual([]);
  expect(exportSessionJson(result.session)).not.toContain(id);
  expect(questions[0].impactedTaskIds).toEqual([claims[0].id]);
  expect(claims[0].impactedTaskIds).toEqual([claims[0].id]);
});
it("keeps questions open across all five dimensions", () => {
  const review = reviewDetails(
    "Can you build 5 pages? Can you provide photos? Can you launch Friday? Is $500 enough? Can we get two revisions?",
    [],
  );
  expect(readiness(review).resolved).toBe(0);
});
it.each([
  ["We will send photos by Friday.", "deadline"],
  ["Budget $500.", "budget"],
  ["We need 2 revisions.", "finish"],
])("requires a complete answer for %s", (source, key) =>
  expect(reviewDetails(source, []).missing).toContain("core-" + key),
);
it("asks about all missing details once", () => {
  const { claims } = reviewDetails("Build a website", []);
  const qs = compileOutputs("", claims, []).questions.items;
  expect(qs).toHaveLength(5);
  expect(compileOutputs("", claims, qs).questions.items).toHaveLength(5);
});
it("marks unresolved booking in both outputs", () => {
  const out = compileOutputs("", [approveClaim(candidate("Add booking"), true)], []);
  for (const section of [out.brief, out.checklist]) expect(section.whatsapp).toMatch(/option not chosen/i);
});
it("recognizes a shop request", () =>
  expect(candidate("Add a shop").implementationForks[0]?.id).toBe("online-shop"));
it("ignores a bank account number", () =>
  expect(candidate("bank account number").implementationForks).toEqual([]));
it.each([[""], ["q", "q"]])("rejects malformed question identifiers %s", (...ids) =>
  expect(
    parseDraft(
      JSON.stringify({
        projectSummary: "",
        claims: [],
        questions: ids.map((id) => ({ id, question: "?", reason: "", impactedTaskIds: [] })),
      }),
    ),
  ).toBeNull(),
);

it("keeps contradictory deadlines open", () => {
  expect(reviewDetails("Launch Friday. Actually launch Monday.", []).missing).toContain("core-deadline");
});

it("keeps an incomplete edited budget actionable without duplicate IDs", () => {
  const partial = { ...approveClaim(candidate("Budget $500."), true), id: "core-budget" };
  const review = reviewDetails("Budget $500.", [partial]);
  expect(new Set(review.claims.map((c) => c.id)).size).toBe(review.claims.length);
  expect(compileOutputs("", review.claims, []).questions.whatsapp).toContain("who approves the cost");
});

it("deduplicates task references and discards unknown targets in model responses", () => {
  const item = {
    id: "a",
    title: "Website",
    category: "Confirmed",
    implementationOpen: false,
    detail: "",
    exactQuote: "Website",
    impactedTaskIds: ["a", "ghost", "a"],
  };
  const questions = [{ id: "q", question: "Which pages?", reason: "", impactedTaskIds: item.impactedTaskIds }];
  const result = parseDraft(JSON.stringify({ questions, claims: [item], projectSummary: "" }));
  expect(result?.claims[0].impactedTaskIds).toEqual(["a"]);
  expect(result?.questions[0].impactedTaskIds).toEqual(["a"]);
});

it.each([
  ["We meet Friday to discuss the proposal.", "deadline", true],
  ["Review on Wednesday. Launch Friday.", "deadline", false],
  ["We supply photos Monday, review Wednesday, and launch Friday.", "deadline", false],
  ["Budget $500. Logo approved by Kim.", "budget", true],
  ["Budget $500 approved by Kim. Budget $800 approved by Sam.", "budget", true],
  ["Budget $500. Kim approves the budget.", "budget", false],
  ["Budget $500 approved by Kim. Budget $500 approved by Kim.", "budget", false],
] as const)("scopes readiness for %s", (source, key, missing) => {
  expect(reviewDetails(source, []).missing.includes("core-" + key)).toBe(missing);
});

it.each([
  ["Add a shop. Actually, skip that.", "shop"],
  ["Add online payment. Actually, remove it.", "online payment"],
  ["Add a shop. No shop.", "shop"],
  ["Add booking. Actually, forget it.", "booking"],
  ["Maybe add online payment later.", "online payment"],
  ["We need a site by Friday. Actually launch Monday.", "site by Friday"],
])("keeps withdrawn or uncertain scope out of approved outputs for %s", (text, quote) => {
  const source = "Include a gallery. " + text;
  const claim = candidate(source, quote);
  expect(claim.category).toBe("Unclear");
  const manual = { ...claim, category: "Confirmed" as const, source: "human" as const };
  expect(approveClaim(manual, true).approvalState).toBe("pending");
  expect(compileOutputs("", [{ ...manual, approvalState:"approved", meaningConfirmedByHuman:true }], []).checklist.items).toEqual([]);
  expect(approveClaim(candidate(source, "gallery"), true).approvalState).toBe("approved");
});

it("warns about competing dates without blocking an unrelated deliverable", () => {
  const c = candidate("Add booking. Launch Friday. Actually launch Monday.", "booking");
  expect(c.trustFlags).toContain("conflicting_date");
  expect(approveClaim(c,true).approvalState).toBe("approved");
});
it("separates an explicit launch from the review milestone in evidence", () => {
  const c = candidate("Review on Wednesday. Launch Friday.", "Launch Friday");
  expect(c.trustFlags).not.toContain("conflicting_date");
  expect(approveClaim(c,true).approvalState).toBe("approved");
});
