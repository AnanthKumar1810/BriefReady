import { describe, expect, it } from "vitest";
import { approveClaim, editClaim } from "./schemas";
import { compileOutputs } from "./compiler";
import { readiness } from "./readiness";
import { proposal, reviewDetails, verifyExtraction } from "./trust-gate";

function draft(text: string) {
  return verifyExtraction(text, {
    projectSummary: "", questions: [],
    claims: [{ id: "task", category: "Confirmed", title: text, detail: "", exactQuote: text,
      implementationOpen: false, impactedTaskIds: [] }],
  }).claims[0];
}

describe("implementation choices", () => {
  it.each([
    ["booking", "Booking and appointments"],
    ["online-shop", "Online shop with e-commerce"],
    ...["login", "sign in", "account", "portal", "dashboard"].map(word => ["portal", word]),
    ...["easy to edit", "update ourselves", "CMS", "admin panel to change text"].map(word => ["cms", word]),
  ])("proposes an exclusion only for A on %s (%s)", (id, text) => {
    const claim = draft(text);
    expect(claim.implementationForks.map(f => f.id)).toEqual([id]);
    const fork = claim.implementationForks[0];
    for (const selectedOption of [undefined, "A", "B"] as const) {
      const approved = approveClaim({ ...claim, implementationForks: [{ ...fork, selectedOption }] }, true);
      const output = compileOutputs("", [approved], []);
      expect(output.exclusions.markdown.includes(proposal)).toBe(selectedOption === "A");
      expect(output.questions.items).toHaveLength(selectedOption === "A" ? 1 : 0);
      if (selectedOption === "A") expect(output.questions.markdown).toContain(fork.options.B.title);
    }
  });
});

const sparse = "Build a salon website";
const complete = "5 pages. We supply photos and copy. Due Friday. Budget $400 approved by Lee. Two revisions. Complete when the site passes review.";
it("asks about each missing dimension once in manual and AI reviews", () => {
  for (const claims of [[], [draft(sparse)]]) {
    const review = reviewDetails(sparse, claims);
    expect(review.claims.filter(c => c.category === "Missing").map(c => c.id))
      .toEqual(["core-count", "core-assets", "core-deadline", "core-budget", "core-finish"]);
    expect(reviewDetails(sparse, review.claims).claims).toEqual(review.claims);
  }
  expect(reviewDetails(complete, []).missing).toEqual([]);
  const budget = { ...draft("Budget"), category: "Missing" as const };
  expect(reviewDetails(sparse, [budget]).claims).toHaveLength(5);
});

it("counts approvals and reopens exactly one check when edited", () => {
  const claim = draft(sparse);
  const report = (item: typeof claim) => readiness(reviewDetails(complete, [item]));
  expect(report(claim).label).toBe("6 of 7 checks resolved");
  const approved = approveClaim(claim, true);
  expect(report(approved).label).toBe("7 of 7 checks resolved");
  const edited = editClaim(approved, { title: "Salon site" });
  expect(report(edited).label).toBe("6 of 7 checks resolved");
  expect(report(edited).blockers[0].label).toBe("1 edited claim needs re-approval");
  expect(report(approveClaim(edited, true)).resolved).toBe(7);
});

it("counts multiple decisions on one claim and identifies the quote", () => {
  const claim = { ...draft("Booking and login"), quoteStatus: "not_found" as const };
  const report = readiness(reviewDetails(complete, [claim]));
  expect(report.blockers.map(b => b.label)).toEqual([
    "2 implementation forks need an option selected", "1 unverified quote", "1 claim needs approval",
  ]);
  expect(report.label).toBe("5 of 9 checks resolved");
});

it("does not treat a photo gallery or a CMS as content ownership", () => {
  const source = "Build a CMS with a photo gallery in 5 pages";
  expect(reviewDetails(source, [draft(source)]).missing).toEqual([
    "core-assets", "core-deadline", "core-budget", "core-finish",
  ]);
});

it("distinguishes a delivery quantity from a deadline", () => {
  const request = "Deliver 5 pages. The client supplies images.";
  expect(reviewDetails(request, []).missing).toEqual(["core-deadline", "core-budget", "core-finish"]);
  expect(reviewDetails(request + " Launch within two weeks.", []).missing)
    .toEqual(["core-budget", "core-finish"]);
});
