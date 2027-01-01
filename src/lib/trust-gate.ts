import type {
  ImplementationFork,
  LlmCandidateClaimSchema,
  LlmCandidateQuestionSchema,
  LlmExtractionSchema,
  QuoteOffsets,
  QuoteVerificationStatus,
  RankedQuestion,
  TrustFlag,
  VerifiedClaim,
} from "./schemas";
import type { z } from "zod";
import { sameScopeWord, scopeWords } from "./scope-words";

type CandidateClaim = z.infer<typeof LlmCandidateClaimSchema>;
type CandidateQuestion = z.infer<typeof LlmCandidateQuestionSchema>;
type Extraction = z.infer<typeof LlmExtractionSchema>;

type QuoteMatch = {
  quoteStatus: QuoteVerificationStatus;
  offsets: QuoteOffsets | null;
};

export function findQuoteOffsets(sourceText: string, quote: string | null): QuoteMatch {
  if (!quote?.trim()) return { quoteStatus: "not_applicable", offsets: null };

  const exactStart = sourceText.indexOf(quote);
  if (exactStart !== -1) {
    return {
      quoteStatus: "verified",
      offsets: { start: exactStart, end: exactStart + quote.length },
    };
  }

  const normalizedQuote = quote.trim().replace(/\s+/g, " ").toLowerCase();
  const spans: QuoteOffsets[] = [];
  const normalizedSource = sourceText.replace(/\s+|[^\s]/gu, (token: string, start: number) => {
    const normalized = /^\s/u.test(token) ? " " : token.toLowerCase();
    const end = start + token.length;
    for (let i = 0; i < normalized.length; i++) spans.push({ start, end });
    return normalized;
  });

  const index = normalizedSource.indexOf(normalizedQuote);
  if (index === -1) return { quoteStatus: "not_found", offsets: null };

  return {
    quoteStatus: "verified",
    offsets: {
      start: spans[index].start,
      end: spans[index + normalizedQuote.length - 1].end,
    },
  };
}

const exclusion = /\b(?:abhi\s+nah[ií]+|baad\s+me(?:in|n)?|nah[ií]+\s+chahiye|not\s+needed|skip\s+for\s+now)\b/i;
const negation = /\b(?:no|not|never|without|exclude(?:d)?|skip|nah[ií]+|don['’]t|doesn['’]t|won['’]t|can['’]t|cannot)\b/i;
const hedge = /\b(?:maybe|later|if\s+possible|probably|nice\s+to\s+have)\b/i;

const months = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
const day = "\\d{1,2}(?:st|nd|rd|th)?";
const dateExpressions = new RegExp(
  [
    "\\d{4}-\\d{1,2}-\\d{1,2}",
    "\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?",
    `(?:${months})\\.?\\s+${day}(?:,?\\s+\\d{4})?`,
    `${day}\\s+(?:of\\s+)?(?:${months})(?:,?\\s+\\d{4})?`,
    "(?:(?:this|next)\\s+)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)",
    "today|tomorrow|tonight|(?:this|next)\\s+(?:week|month)",
    "(?:within|in)\\s+\\d+\\s+(?:(?:business|working)\\s+)?(?:hours?|days?|weeks?|months?)",
    "end\\s+of\\s+(?:day|week|month)|EOD|EOW|EOM",
  ].map((expression) => `\\b(?:${expression})\\b`).join("|"),
  "gi",
);

const wordingFlags = [
  ["negation_detected", negation], ["hinglish_exclusion", exclusion], ["hedge_word", hedge],
] as const;

const exclusionFillers = new Set([
  "a", "abhi", "add", "any", "baad", "chahiye", "exclude", "for", "from", "in", "me", "mein",
  "nahi", "nahin", "needed", "no", "not", "now", "our", "please", "skip", "the", "this", "version",
]);

function sourceContext(sourceText: string) {
  const clauses = Array.from(sourceText.matchAll(/[^.!?;\n]+/g), (match) => ({
    text: match[0], start: match.index, end: match.index + match[0].length,
  }));
  const dates = Array.from(sourceText.matchAll(dateExpressions));
  const distinctDates = new Set(dates.map(([date]) =>
    date.toLowerCase().replace(/(\d)(?:st|nd|rd|th)\b/g, "$1").replace(/\s+/g, " "),
  ));
  return { clauses, conflictingDates: distinctDates.size >= 2 ? dates : [] };
}

export function inspectClaimEvidence(claim: CandidateClaim, sourceText: string, context = sourceContext(sourceText)) {
  const { quoteStatus, offsets } = findQuoteOffsets(sourceText, claim.exactQuote);
  const trustFlags = new Set<TrustFlag>();
  const trustEvidence: NonNullable<VerifiedClaim["trustEvidence"]> = [];
  if (quoteStatus === "not_applicable") trustFlags.add("missing_quote");
  if (quoteStatus === "not_found") trustFlags.add("unverified_quote");

  const wording = [claim.title, claim.detail, offsets ? "" : claim.exactQuote].join("\n");
  for (const [flag, expression] of wordingFlags) if (expression.test(wording)) trustFlags.add(flag);

  if (offsets) {
    const linked = new Set<number>();
    const claimWords = scopeWords(`${claim.title} ${claim.detail} ${sourceText.slice(offsets.start, offsets.end)}`);
    for (const [index, clause] of context.clauses.entries()) {
      if (clause.start < offsets.end && clause.end > offsets.start &&
          sourceText.slice(Math.max(clause.start, offsets.start), Math.min(clause.end, offsets.end)).trim()) {
        linked.add(index);
        const previous = context.clauses[index - 1];
        // A continuation like "don't include it" refers to the clause before the semicolon.
        if (previous && /^;\s*$/.test(sourceText.slice(previous.end, clause.start)) &&
            /^\s*(?:don['’]t|do not|skip|leave out)\s+(?:(?:include|add)\s+)?(?:it|that|them)\b/i.test(clause.text)) {
          linked.add(index - 1);
        }
      }
      if (exclusion.test(clause.text)) {
        const subject = scopeWords(clause.text).filter((word) => !exclusionFillers.has(word));
        // Link an exclusion elsewhere only when the claim names its scope.
        if (subject.length && subject.every((word) => claimWords.some((claimWord) => sameScopeWord(word, claimWord)))) {
          linked.add(index);
        }
      }
    }
    for (const [flag, expression] of wordingFlags) {
      for (const index of linked) {
        const clause = context.clauses[index];
        for (const marker of clause.text.matchAll(new RegExp(expression.source, `${expression.flags}g`))) {
          const start = clause.start + marker.index;
          trustFlags.add(flag);
          trustEvidence.push({ flag, offsets: { start, end: start + marker[0].length } });
        }
      }
    }
  }

  for (const date of context.conflictingDates) {
    trustFlags.add("conflicting_date");
    trustEvidence.push({ flag: "conflicting_date", offsets: { start: date.index, end: date.index + date[0].length } });
  }
  return { quoteStatus, quoteOffsets: offsets, trustFlags: [...trustFlags], trustEvidence };
}

export function detectFlags(claim: CandidateClaim, sourceText: string): TrustFlag[] {
  return inspectClaimEvidence(claim, sourceText).trustFlags;
}

export function detectImplementationFork(claim: CandidateClaim): ImplementationFork[] {
  const wording = [claim.title, claim.detail, claim.exactQuote].join("\n");
  const forks: ImplementationFork[] = [];

  if (/\b(?:book\s+online|appointments?|bookings?|slots?)\b/i.test(wording)) {
    forks.push({
      id: "booking",
      title: "Booking",
      detail: "Choose how clients request or book an appointment.",
      options: {
        A: { title: "Booking request", detail: "Add a WhatsApp link or a booking request form." },
        B: { title: "Live booking", detail: "Add a live calendar with slot availability and reminders." },
      },
    });
  }
  if (/\b(?:online\s+shop|store|sell\s+products|e[- ]?commerce|checkout)\b/i.test(wording)) {
    forks.push({
      id: "online-shop",
      title: "Online Shop",
      detail: "Choose how customers browse and order products.",
      options: {
        A: { title: "Product catalog", detail: "Show products with a WhatsApp enquiry link." },
        B: { title: "Full online shop", detail: "Add a cart, checkout, inventory, and a payment gateway." },
      },
    });
  }
  return forks;
}

export function rankQuestions(
  questions: readonly CandidateQuestion[],
  claims: readonly Pick<VerifiedClaim, "id">[],
): RankedQuestion[] {
  const ids = new Set(claims.map(({ id }) => id));
  return questions
    .map((question) => {
      const impactedTaskIds = [...new Set(question.impactedTaskIds.filter((id) => ids.has(id)))];
      const impactCount = impactedTaskIds.length;
      const priority = impactCount >= 2 ? "High" : impactCount === 1 ? "Medium" : "Low";
      return { ...question, impactedTaskIds, impactCount, priority } as const;
    })
    .sort((a, b) => b.impactCount - a.impactCount)
    .map((question, index) => ({ ...question, rank: index + 1 }));
}

export function verifyExtraction(sourceText: string, extraction: Extraction) {
  const context = sourceContext(sourceText);
  const claims = extraction.claims.map((claim): VerifiedClaim => {
    const evidence = inspectClaimEvidence(claim, sourceText, context);
    const { quoteStatus, trustFlags } = evidence;
    const needsReview =
      quoteStatus !== "verified" ||
      trustFlags.includes("negation_detected") ||
      trustFlags.includes("hinglish_exclusion");

    return {
      ...claim,
      category: claim.category === "Confirmed" && needsReview ? "Unclear" : claim.category,
      source: "ai",
      ...evidence,
      implementationForks: detectImplementationFork(claim),
      approvalState: "pending",
      meaningConfirmedByHuman: false,
    };
  });

  return {
    projectSummary: extraction.projectSummary,
    claims,
    questions: rankQuestions(extraction.questions, claims),
  };
}
