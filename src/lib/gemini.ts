import { z } from "zod";

const geminiResponse = z.object({
  candidates: z.array(z.object({
    finishReason: z.literal("STOP"),
    content: z.object({
      parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })),
    }),
  })).min(1),
});

export class GeminiQuotaError extends Error {}
export class GeminiTransientError extends Error {}

export async function generateGeminiDraft({
  apiKey, model, message, instructions, schema, signal,
}: {
  apiKey: string;
  model: string;
  message: string;
  instructions: string;
  schema: Record<string, unknown>;
  signal: AbortSignal;
}): Promise<string> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: "user", parts: [{ text: message }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: schema,
          maxOutputTokens: 4_500,
        },
      }),
      signal,
    },
  ).catch((error) => {
    if (signal.aborted) throw error;
    throw new GeminiTransientError("Gemini network failure");
  });
  if (response.status === 408 || response.status >= 500)
    throw new GeminiTransientError("Gemini temporarily unavailable");
  if (response.status === 429) throw new GeminiQuotaError();
  if (!response.ok) throw new Error("Gemini request failed");

  const body: unknown = await response.json().catch((error) => {
    if (signal.aborted) throw error;
    return null;
  });
  const parsed = geminiResponse.safeParse(body);
  if (!parsed.success) return "";
  return parsed.data.candidates[0].content.parts
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("");
}
