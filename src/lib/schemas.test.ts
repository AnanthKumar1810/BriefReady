import { describe, expect, it } from "vitest";
import {
  approveClaim,
  editClaim,
  LlmExtractionSchema,
  type VerifiedClaim,
} from "./schemas";

const candidate = {
  id: "claim-1",
  title: "Deliver a homepage",
  detail: "The brief calls for a homepage.",
  category: "Confirmed" as const,
  implementationOpen: false,
  exactQuote: "Deliver a homepage",
  impactedTaskIds: ["task-1"],
};

const extraction = {
  projectSummary: "A small website project",
  claims: [candidate],
  questions: [],
};

const verifiedClaim: VerifiedClaim = {
  ...candidate,
  source: "ai",
  quoteStatus: "verified",
  quoteOffsets: { start: 0, end: 18 },
  trustFlags: [],
  implementationForks: [],
  approvalState: "approved",
  meaningConfirmedByHuman: true,
};

describe("LLM extraction boundary", () => {
  it("rejects model-supplied approval state", () => {
    expect(
      LlmExtractionSchema.safeParse({
        ...extraction,
        claims: [{ ...candidate, approvalState: "approved" }],
      }).success,
    ).toBe(false);
  });

  it("rejects model-supplied offsets", () => {
    expect(
      LlmExtractionSchema.safeParse({
        ...extraction,
        claims: [{ ...candidate, offsets: { start: 0, end: 18 } }],
      }).success,
    ).toBe(false);
  });

  it("rejects unlisted claim categories", () => {
    expect(
      LlmExtractionSchema.safeParse({
        ...extraction,
        claims: [{ ...candidate, category: "Confirmed goal" }],
      }).success,
    ).toBe(false);
  });
});

describe("human approval", () => {
  it("requires reapproval after an approved claim is edited", () => {
    const edited = editClaim(verifiedClaim, { title: "Deliver two homepages" });

    expect(edited).toMatchObject({
      title: "Deliver two homepages",
      approvalState: "needs_reapproval",
      meaningConfirmedByHuman: false,
    });
    expect(verifiedClaim.approvalState).toBe("approved");
  });

  it("refuses an AI Confirmed claim when its quote was not found", () => {
    const claim = {
      ...verifiedClaim,
      quoteStatus: "not_found" as const,
      approvalState: "pending" as const,
      meaningConfirmedByHuman: false,
    };

    expect(approveClaim(claim, true)).toEqual(claim);
  });

  it("requires the human to confirm meaning", () => {
    const claim = {
      ...verifiedClaim,
      approvalState: "pending" as const,
      meaningConfirmedByHuman: false,
    };

    expect(approveClaim(claim, false)).toEqual(claim);
    expect(approveClaim(claim, true)).toMatchObject({
      approvalState: "approved",
      meaningConfirmedByHuman: true,
    });
  });
});

it.each([{ title: "New" }, { detail: "Changed" }, { exactQuote: null }, { category: "Excluded" as const },
  { impactedTaskIds: [] }, { implementationOpen: true }])("expires both approval fields on %o", patch => {
  expect(editClaim(verifiedClaim, patch)).toMatchObject({ approvalState: "needs_reapproval", meaningConfirmedByHuman: false });
});
