import type { verifyExtraction } from "@/lib/trust-gate";
import type { QuoteOffsets, RankedQuestion, VerifiedClaim } from "@/lib/schemas";

export type DraftInput = {
  message: string;
  optIn: boolean;
  toSourceOffsets: (offsets: QuoteOffsets) => QuoteOffsets | null;
};

export type Comparison = ReturnType<typeof verifyExtraction>["beforeVerification"];

type DraftResponse = {
  beforeVerification: Comparison;
  projectSummary: string;
  claims: VerifiedClaim[];
  questions: RankedQuestion[];
  meta: { model: string; latencyMs: number };
};

export function useDraftAnalysis() {
  async function analyze({ message, optIn }: DraftInput, signal: AbortSignal): Promise<DraftResponse> {
    if (!optIn) throw new Error("Opt in before sending a message for AI analysis.");

    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, optIn }),
      signal,
    });
    if (response.status === 429) throw new Error("Too many AI requests. Retry later or select Add Claim.");
    if (response.status === 504) throw new Error("AI analysis timed out. Retry Analyze with AI or select Add Claim.");
    const result = await response.json();
    if (!response.ok) {
      throw new Error(typeof result?.error === "string" ? result.error : "AI analysis is unavailable.");
    }
    if (typeof result?.projectSummary !== "string" || !Array.isArray(result.claims) || !Array.isArray(result.questions)) {
      throw new Error("AI analysis didn't return a usable draft.");
    }
    return result;
  }

  return { analyze };
}
