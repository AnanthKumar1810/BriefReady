import { expect, it } from "vitest";
import { matchesExcludedScope } from "./score-exclusion";

const subscriptionExclusion = {
  scope: "recurring subscriptions",
  sourceQuote: "Skip for now any recurring subscriptions",
  aliases: ["subscriptions", "recurring orders"],
};

it("counts a singular subscription claim against h07's plural exclusion", () => {
  expect(matchesExcludedScope({
    title: "Subscription model",
    detail: "Recurring subscription functionality is required.",
    exactQuote: "list subscriptions as required.",
  }, subscriptionExclusion)).toBe(true);
});

it("recognizes common inflections without counting partial words", () => {
  const exclusion = { scope: "delivery category", sourceQuote: "Do not add a delivery category", aliases: [] };
  expect(matchesExcludedScope({ title: "Delivery categories", detail: "", exactQuote: null }, exclusion)).toBe(true);
  expect(matchesExcludedScope({ title: "Unsubscription guide", detail: "", exactQuote: null }, subscriptionExclusion)).toBe(false);
});
