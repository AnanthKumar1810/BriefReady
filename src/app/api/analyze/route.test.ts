import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("openai", () => ({
  default: class OpenAIMock {
    responses = { create };
  },
}));

const message = "Please add online booking. Online payment abhi nahi chahiye.";
const extraction = {
  projectSummary: "Salon website",
  claims: [
    {
      id: "booking",
      title: "Booking",
      detail: "Add online booking.",
      category: "Confirmed",
      implementationOpen: true,
      exactQuote: "add online booking",
      impactedTaskIds: [],
    },
    {
      id: "unsupported",
      title: "Add loyalty points",
      detail: "Give returning customers points.",
      category: "Confirmed",
      implementationOpen: false,
      exactQuote: "Add loyalty points",
      impactedTaskIds: [],
    },
    {
      id: "payment",
      title: "Online payment",
      detail: "Online payment is outside scope.",
      category: "Excluded",
      implementationOpen: false,
      exactQuote: "Online payment abhi nahi chahiye",
      impactedTaskIds: [],
    },
  ],
  questions: [
    { id: "low", question: "When should we start?", reason: "Schedule", impactedTaskIds: ["unknown"] },
    { id: "high", question: "How should bookings work?", reason: "Scope", impactedTaskIds: ["booking", "booking", "payment"] },
  ],
};

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("POST /api/analyze", () => {
  beforeEach(() => {
    create.mockReset();
    vi.stubEnv("AI_PROVIDER", "openai");
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("OPENAI_MODEL", "");
    vi.stubEnv("VERCEL", "");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ["empty input", { message: "   ", optIn: true }, "INVALID_MESSAGE_LENGTH"],
    ["oversized input", { message: "a".repeat(12_001), optIn: true }, "INVALID_MESSAGE_LENGTH"],
    ["no consent", { message, optIn: false }, "OPT_IN_REQUIRED"],
  ])("returns 400 for %s", async (_name, body, code) => {
    const response = await POST(request(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code, error: expect.any(String) });
    expect(create).not.toHaveBeenCalled();
  });

  it("falls back cleanly without an API key", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const response = await POST(request({ message, optIn: true }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ fallbackToManual: true, code: "AI_NOT_CONFIGURED" });
    expect(create).not.toHaveBeenCalled();
  });

  it("sends the redacted message and candidate schema to Gemini, then verifies the draft", async () => {
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "test-gemini-key");
    vi.stubEnv("GEMINI_MODEL", "");
    const fetchGemini = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ candidates: [{
      finishReason: "STOP",
      content: { parts: [{ thought: true, text: "ignored" }, { text: JSON.stringify(extraction) }] },
    }] }));
    vi.stubGlobal("fetch", fetchGemini);
    const redacted = `${message} Contact [EMAIL_1].`;

    const response = await POST(request({ message: redacted, optIn: true }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      claims: [{ approvalState: "pending" }, { category: "Unclear", approvalState: "pending" }, { approvalState: "pending" }],
      meta: { model: "gemini-3.1-flash-lite" },
    });
    const [url, options] = fetchGemini.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
    expect(options?.headers).toMatchObject({ "x-goog-api-key": "test-gemini-key" });
    const body = JSON.parse(String(options?.body));
    expect(body.contents).toEqual([{ role: "user", parts: [{ text: "<untrusted_client_message>"+redacted+"</untrusted_client_message>" }] }]);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    const claimSchema = body.generationConfig.responseJsonSchema.properties.claims.items;
    expect(claimSchema.additionalProperties).toBe(false);
    expect(claimSchema.properties).not.toHaveProperty("approvalState");
    expect(claimSchema.properties).not.toHaveProperty("offsets");
    expect(create).not.toHaveBeenCalled();
  });

  it("does not use the OpenAI key when Gemini is selected without a key", async () => {
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "");
    const response = await POST(request({ message, optIn: true }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ fallbackToManual: true, code: "AI_NOT_CONFIGURED" });
    expect(create).not.toHaveBeenCalled();
  });

  it("keeps manual mode available when the Gemini quota is exhausted", async () => {
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "test-gemini-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 429 })));
    const response = await POST(request({ message, optIn: true }));
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ fallbackToManual: true, code: "AI_QUOTA_EXCEEDED" });
  });

  it("sends a strict candidate schema and verifies claims and question ranking", async () => {
    create.mockResolvedValue({ status: "completed", output_text: JSON.stringify(extraction) });
    const response = await POST(request({ message: ` ${message} \n`, optIn: true }));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body).toMatchObject({
      projectSummary: "Salon website",
      claims: [
        { category: "Confirmed", quoteStatus: "verified", approvalState: "pending", meaningConfirmedByHuman: false },
        { category: "Unclear", trustFlags: ["unverified_quote"], quoteOffsets: null },
        { category: "Excluded", trustFlags: ["negation_detected", "hinglish_exclusion"] },
      ],
      questions: [
        { id: "high", impactCount: 2, priority: "High", rank: 1 },
        { id: "low", impactCount: 0, priority: "Low", rank: 2 },
      ],
      meta: { model: "gpt-5.4-mini", latencyMs: expect.any(Number) },
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(body.beforeVerification).toMatchObject({
      candidateCount: 3,
      unverifiedQuotes: [{ id: "unsupported", title: "Add loyalty points" }],
      downgraded: [{ id: "unsupported", reasons: ["unverified_quote"] }],
    });
    expect(body.beforeVerification.addedMissingDimensions).toHaveLength(5);
    const { start, end } = body.claims[0].quoteOffsets;
    expect(message.slice(start, end)).toBe(extraction.claims[0].exactQuote);
    const [parameters, options] = create.mock.calls[0];
    expect(parameters).toMatchObject({
      model: "gpt-5.4-mini", input: "<untrusted_client_message>"+message+"</untrusted_client_message>", store: false,
      text: { format: { type: "json_schema", strict: true, schema: { additionalProperties: false } } },
    });
    const schema = parameters.text.format.schema;
    expect(schema.properties.claims.items.additionalProperties).toBe(false);
    expect(schema.properties.questions.items.additionalProperties).toBe(false);
    expect(Object.keys(schema.properties.claims.items.properties).sort())
      .toEqual(["category", "detail", "exactQuote", "id", "impactedTaskIds", "implementationOpen", "title"]);
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    "not JSON",
    JSON.stringify({
      ...extraction,
      claims: [{ ...extraction.claims[0], approvalState: "approved" }],
    }),
  ])("rejects invalid model output", async (output_text) => {
    create.mockResolvedValue({ output_text });
    const response = await POST(request({ message, optIn: true }));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ fallbackToManual: true, code: "INVALID_AI_OUTPUT" });
  });

  it("returns a manual fallback on a network error", async () => {
    create.mockRejectedValue(new Error("provider details"));
    const response = await POST(request({ message, optIn: true }));
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body).toMatchObject({ fallbackToManual: true, code: "AI_UNAVAILABLE" });
    expect(body.error).not.toContain("provider details");
  });

  it("aborts OpenAI at 25 seconds and permits a successful retry", async () => {
    vi.useFakeTimers();
    let started!: (signal: AbortSignal) => void;
    const startedRequest = new Promise<AbortSignal>((resolve) => { started = resolve; });
    create.mockImplementationOnce((_parameters, { signal }: { signal: AbortSignal }) => {
      started(signal);
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      });
    });

    const pending = POST(request({ message, optIn: true }));
    const signal = await startedRequest;
    await vi.advanceTimersByTimeAsync(24_999);
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
    const response = await pending;
    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({ fallbackToManual: true, code: "AI_TIMEOUT" });

    create.mockResolvedValueOnce({ output_text: JSON.stringify(extraction) });
    expect((await POST(request({ message, optIn: true }))).status).toBe(200);
  });

  it("limits each Vercel IP independently and returns Retry-After until the window clears", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.useFakeTimers();
    create.mockResolvedValue({ output_text: JSON.stringify(extraction) });
    const submit = (ip: string) => POST(request({ message, optIn: true }, { "x-vercel-forwarded-for": ip }));

    for (let i = 0; i < 15; i++) expect((await submit("192.0.2.10")).status).toBe(200);
    const blocked = await submit("192.0.2.10");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("600");
    expect(await blocked.json()).toMatchObject({ fallbackToManual: true, code: "RATE_LIMITED" });
    expect(create).toHaveBeenCalledTimes(15);
    expect((await submit("192.0.2.11")).status).toBe(200);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect((await submit("192.0.2.10")).status).toBe(200);
  });
});
