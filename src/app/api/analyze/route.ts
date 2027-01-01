import { z } from "zod";
import { checkAnalyzeRateLimit, getAnalyzeClientIp } from "@/lib/rate-limit";
import { GeminiQuotaError } from "@/lib/gemini";
import { DRAFT_TIMEOUT_MS, generateDraft, getDraftConfig, parseDraft } from "@/lib/draft-extraction";
import { verifyExtraction } from "@/lib/trust-gate";

const requestSchema = z.strictObject({
  message: z.string(),
  optIn: z.literal(true),
});

function response(body: object, status = 200, headers?: Record<string, string>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function fallback(status: number, code: string, error: string, headers?: Record<string, string>) {
  return response({ fallbackToManual: true, code, error }, status, headers);
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    const limit = 32 * 1024;
    const tooLarge = () => response({ code: "BODY_TOO_LARGE", error: "Shorten your message to fit within 32 KB and try again." }, 413);
    if (Number(request.headers.get("content-length")) > limit) return tooLarge();
    const reader = request.body?.getReader();
    if (!reader) return response({ error: "Send a JSON message." }, 400);
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    let text = "";
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > limit) {
        void reader.cancel().catch(() => {});
        return tooLarge();
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    payload = JSON.parse(text + decoder.decode());
  } catch {
    return response({ code: "INVALID_JSON", error: "Send a valid JSON message." }, 400);
  }

  const input = requestSchema.safeParse(payload);
  if (!input.success) {
    const missingConsent = input.error.issues.some((issue) => issue.path[0] === "optIn");
    return response(missingConsent
      ? { code: "OPT_IN_REQUIRED", error: "Opt in before sending a message for AI analysis." }
      : { code: "INVALID_INPUT", error: "Send a message as text." }, 400);
  }

  const message = input.data.message.trim();
  if (message.length < 10 || message.length > 12_000) {
    return response({ code: "INVALID_MESSAGE_LENGTH", error: "Enter a message between 10 and 12,000 characters." }, 400);
  }

  const limit = checkAnalyzeRateLimit(getAnalyzeClientIp(request.headers));
  if (!limit.allowed) {
    return fallback(429, "RATE_LIMITED", "Too many AI requests. Try again later or keep working manually.", {
      "Retry-After": String(limit.retryAfter),
    });
  }

  const config = getDraftConfig();
  if (!config) {
    return fallback(503, "AI_NOT_CONFIGURED", "AI analysis is not configured. You can keep working in manual mode.");
  }

  const controller = new AbortController();
  const abort = () => controller.abort();
  request.signal.addEventListener("abort", abort, { once: true });
  if (request.signal.aborted) abort();
  const timer = setTimeout(abort, DRAFT_TIMEOUT_MS);
  const started = performance.now();

  try {
    const extraction = parseDraft(await generateDraft(config, message, controller.signal));
    if (!extraction) {
      return fallback(502, "INVALID_AI_OUTPUT", "AI analysis didn't return a usable draft. You can keep working manually.");
    }

    // The same validated extraction supplies both the comparison and the review cards.
    const verified = verifyExtraction(message, extraction);
    return response({ ...verified, meta: { model: config.model, latencyMs: Math.round(performance.now() - started) } });
  } catch (error) {
    if (controller.signal.aborted) {
      return fallback(504, "AI_TIMEOUT", "AI analysis timed out. You can retry or keep working manually.");
    }
    if (error instanceof GeminiQuotaError) {
      return fallback(429, "AI_QUOTA_EXCEEDED", "Gemini's request limit was reached. Try again later or keep working manually.");
    }
    return fallback(502, "AI_UNAVAILABLE", "Couldn't reach AI analysis. You can retry or keep working manually.");
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", abort);
  }
}
