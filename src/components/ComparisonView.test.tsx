// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ComparisonView } from "./ComparisonView";

afterEach(cleanup);

it("keeps absent evidence separate from failed quote matches", () => {
  render(<ComparisonView summary={{
    candidateCount: 3, downgraded: [], addedMissingDimensions: [],
    unverifiedQuotes: [
      { id: "assets", title: "Assets", quoteStatus: "not_applicable" },
      { id: "copy", title: "Copy", quoteStatus: "not_applicable" },
      { id: "dates", title: "Deadline", quoteStatus: "not_found" },
    ],
  }} />);
  expect(screen.getByText("Claims without a source quote (2)").nextElementSibling?.textContent)
    .toBe("Assets — no quote supplied");
  expect(screen.getByText("Quotes not found in the message (1)").nextElementSibling?.textContent)
    .toBe("Deadline — check the quoted text");
});

it("does not count a missing asset as a failed quote match", () => {
  render(<ComparisonView summary={{
    candidateCount: 1, downgraded: [], addedMissingDimensions: [],
    unverifiedQuotes: [{ id: "assets", title: "Assets", quoteStatus: "not_applicable" }],
  }} />);
  expect(screen.getByText("Quotes not found in the message (0)")).toBeTruthy();
  expect(screen.getByText("Claims without a source quote (1)")).toBeTruthy();
});
