import { readPayload, response, fallback } from "@/lib/api-body";
import { compareReply, replyRequest } from "@/lib/reply-provider";
import { checkAnalyzeRateLimit, getAnalyzeClientIp } from "@/lib/rate-limit";
import { GeminiQuotaError } from "@/lib/gemini";

export const maxDuration = 30;

export async function POST(request: Request) {
  const body = await readPayload(request);
  if (body instanceof Response) return body;
  const parsed = replyRequest.safeParse(body.payload);
  if (!parsed.success)
    return fallback(
      400,
      "INVALID_REPLY",
      "Check consent, the original scope and reply length (10 to 12,000 characters).",
    );
  const limit = checkAnalyzeRateLimit(getAnalyzeClientIp(request.headers));
  if (!limit.allowed)
    return fallback(429, "RATE_LIMITED", "Please retry later or compare manually.", {
      "Retry-After": String(limit.retryAfter),
    });
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return fallback(503, "AI_NOT_CONFIGURED", "Gemini is unavailable. Compare the reply manually.");
  try {
    return response(await compareReply(parsed.data, key, request.signal));
  } catch (error) {
    if (error instanceof GeminiQuotaError)
      return fallback(429, "AI_QUOTA_EXCEEDED", "Gemini quota reached. Compare manually.");
    if (error instanceof Error && error.name === "TimeoutError")
      return fallback(504, "AI_TIMEOUT", "Comparison timed out. Compare manually.");
    return fallback(
      502,
      error instanceof SyntaxError ? "INVALID_AI_OUTPUT" : "AI_UNAVAILABLE",
      "Could not verify the reply. Compare manually.",
    );
  }
}
