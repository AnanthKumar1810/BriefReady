import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const replyMessage = "Actually skip the Gallery page for now";
const proposal = {
  id: "p", action: "supersede_or_conflict", targetClaimId: "g",
  proposedTitle: "Gallery page", proposedDetail: "Skip the gallery",
  proposedCategory: "Excluded", exactQuote: replyMessage, rationale: "Withdrawn",
};
const draft = (patch = {}) => JSON.stringify({ replySummary: "Update", proposals: [{ ...proposal, ...patch }] });
const response = (text: string) => Response.json({
  candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }],
});
const request = () => POST(new Request("http://localhost/api/reconcile", {
  method: "POST",
  body: JSON.stringify({
    replyMessage, optIn: true, turn1Questions: [],
    turn1Claims: [{ id: "g", title: "Gallery page", category: "Confirmed" }],
  }),
}));
const provider = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test");
  vi.stubGlobal("fetch", provider.mockReset());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("unwraps only a whole JSON fence and fills absent nullable fields before verification", async () => {
  provider.mockResolvedValueOnce(response("```json\r\n" + draft() + "\r\n```"));
  const result = await request();
  expect(result.status).toBe(200);
  expect((await result.json()).proposals[0]).toMatchObject({
    decisionState: "pending", targetQuestionId: null, proposedForkOption: null,
    quoteStatus: "verified", offsets: { start: 0, end: replyMessage.length },
  });
  expect(provider).toHaveBeenCalledTimes(1);
});

it.each(["truncated", "schema", "network", "503"])("recovers once from %s on the original deadline", async (kind) => {
  if (kind === "network") provider.mockRejectedValueOnce(new TypeError("offline"));
  else if (kind === "503") provider.mockResolvedValueOnce(new Response(null, { status: 503 }));
  else provider.mockResolvedValueOnce(response(kind === "schema" ? draft({ proposedForkOption: "A" }) : "{"));
  provider.mockResolvedValueOnce(response(draft()));
  expect((await request()).status).toBe(200);
  expect(provider).toHaveBeenCalledTimes(2);
  expect(provider.mock.calls[1][1]?.signal).toBe(provider.mock.calls[0][1]?.signal);
});

it.each([{ approvalState: "approved" }, { flags: [] }, { offsets: {} }, { targetClaimId: null }, { targetQuestionId: "q" }])(
  "never accepts forbidden fields or inconsistent targets %#", async (patch) => {
    provider.mockImplementation(async () => response(draft(patch)));
    const result = await request();
    expect(result.status).toBe(502);
    expect(await result.json()).toMatchObject({ code: "INVALID_AI_OUTPUT" });
    expect(provider).toHaveBeenCalledTimes(2);
  },
);

it.each([400, 403, 429])("does not retry provider status %i", async (status) => {
  provider.mockResolvedValueOnce(new Response(null, { status }));
  expect((await request()).status).toBe(status === 429 ? 429 : 502);
  expect(provider).toHaveBeenCalledTimes(1);
});
