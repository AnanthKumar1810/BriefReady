import { describe, expect, it } from "vitest";
import { detectAndRedactPii } from "./redactor";
import { sampleClientMessages } from "./samples";

describe("detectAndRedactPii", () => {
  it("redacts Indian and international phones, emails, and UPI handles", () => {
    const text = "Call +91 98765 43210, 9876543210, or +44 7700 900123. Email desk@example.com. UPI: demo@upi, demo@okaxis, demo@ybl.";
    const { redactedText, findings } = detectAndRedactPii(text);
    expect(findings.map(({ type, original }) => [type, original])).toEqual([
      ["phone", "+91 98765 43210"],
      ["phone", "9876543210"],
      ["phone", "+44 7700 900123"],
      ["email", "desk@example.com"],
      ["upi", "demo@upi"],
      ["upi", "demo@okaxis"],
      ["upi", "demo@ybl"],
    ]);
    expect(redactedText).toBe("Call [PHONE_1], [PHONE_2], or [PHONE_3]. Email [EMAIL_4]. UPI: [UPI_5], [UPI_6], [UPI_7].");
  });

  it("preserves other text exactly and keeps offsets in the original string", () => {
    const text = "✨ Hi!  Email desk@example.com\n\nNeed launch by 15 Jan.\t[EMAIL_1]";
    const { redactedText, findings } = detectAndRedactPii(text);
    expect(findings).toHaveLength(1);
    const [finding] = findings;
    expect(text.slice(finding.start, finding.end)).toBe("desk@example.com");
    expect(finding.placeholder).not.toBe("[EMAIL_1]");
    expect(redactedText.replace(finding.placeholder, finding.original)).toBe(text);
  });

  it("redacts keys and tokens while preserving their labels", () => {
    const text = 'OPENAI_API_KEY="demo_key_123456789"\nAuthorization: Bearer demo.jwt.token123';
    const { redactedText, findings } = detectAndRedactPii(text);
    expect(findings.map(({ type }) => type)).toEqual(["api_key", "api_key"]);
    expect(redactedText).toBe('OPENAI_API_KEY="[API_KEY_1]"\nAuthorization: Bearer [API_KEY_2]');
  });

  it("supports optional financial detection and individual overrides", () => {
    const text = "Budget: ₹45,000. Bank account no: 9876543210. Phone: +1 (202) 555-0147.";
    const defaults = detectAndRedactPii(text);
    expect(defaults.findings.map(({ type }) => type)).toEqual(["phone"]);

    const { redactedText, findings } = detectAndRedactPii(text, {
      financial: true,
      bank_account: false,
      phone: false,
    });
    expect(findings.map(({ type, original }) => [type, original])).toEqual([["budget", "₹45,000"]]);
    expect(redactedText).toBe("Budget: [BUDGET_1]. Bank account no: 9876543210. Phone: +1 (202) 555-0147.");
    expect(detectAndRedactPii("Budget: 45000.", { budget: true }).redactedText)
      .toBe("Budget: [BUDGET_1].");
    expect(detectAndRedactPii(text, { financial: true }).findings.map(({ type }) => type))
      .toEqual(["budget", "bank_account", "phone"]);
  });

  it("can disable email and UPI independently", () => {
    const text = "demo@ybl desk@example.com";
    expect(detectAndRedactPii(text, { upi: false }).redactedText).toBe("demo@ybl [EMAIL_1]");
    expect(detectAndRedactPii(text, { email: false }).redactedText).toBe("[UPI_1] desk@example.com");
  });

  it.each(["", "💇🏽‍♀️✨🗓️", "x".repeat(300_000)])(
    "preserves input without findings (%#)",
    (text) => {
      expect(detectAndRedactPii(text)).toEqual({ redactedText: text, findings: [] });
    },
  );

  it("redacts the clinic sample and keeps both deadlines", () => {
    const clinic = sampleClientMessages.find(({ id }) => id === "clinic-redesign")!;
    const { redactedText, findings } = detectAndRedactPii(clinic.message);
    expect(findings.map(({ type }) => type)).toEqual(["phone", "email", "upi"]);
    expect(redactedText).toContain("need launch by 15 Jan");
    expect(redactedText).toContain("before 5 Jan for inauguration");
  });
});

it("masks a standalone Gemini token without a key label", () => {
  const token = "AQ." + "x".repeat(48);
  const result = detectAndRedactPii("Please remove " + token);
  expect(result.redactedText).not.toContain(token);
  expect(result.findings[0].type).toBe("api_key");
});

it("keeps overlapping phone-like emails and UPI handles intact as single redactions", () => {
  const result = detectAndRedactPii("9876543210@upi or 9876543210@example.org");
  expect(result.findings.map(f => f.type)).toEqual(["upi", "email"]);
  expect(result.redactedText).toBe("[UPI_1] or [EMAIL_2]");
});
