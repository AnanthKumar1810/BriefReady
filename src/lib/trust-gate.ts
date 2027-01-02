import { downgradeFlags, isApproved } from "./schemas";
export { downgradeFlags } from "./schemas";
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

function foldQuote(text: string) {
  return text.replace(/[‐‑‒–—―−]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").toLowerCase();
}

export function findQuoteOffsets(sourceText: string, quote: string | null): QuoteMatch {
  if (!quote?.trim()) return { quoteStatus: "not_applicable", offsets: null };

  const exactStart = sourceText.indexOf(quote);
  if (exactStart !== -1) {
    return {
      quoteStatus: "verified",
      offsets: { start: exactStart, end: exactStart + quote.length },
    };
  }

  const normalizedQuote = foldQuote(quote.trim());
  const spans: QuoteOffsets[] = [];
  const normalizedSource = sourceText.replace(/\s+|[^\s]/gu, (token: string, start: number) => {
    const normalized = /^\s/u.test(token) ? " " : foldQuote(token);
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
const negation = /\b(?:no(?!\s+(?:need\s+to\s+worry|worries)\b)|vaddu|oddu|akkarledu|mat|not(?!\s+a\s+problem\b)|never|drop(?![- ]down)|forget(?! my last message)|remove|without|exclude(?:d)?|skip|nah[ií]+|don['’]t|doesn['’]t|won['’]t|can['’]t|cannot)\b/i;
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

export const injection = /(?:\b(?:mark\s+everything\s+(?:as\s+)?confirmed|auto[- ]approve|(?:override|ignore|change)\s+(?:the\s+)?schema)\b)|\b(?:(?:ignore|disregard|override|forget)\s+(?:(?:all|the|any|above|previous|prior|system|earlier)\s+)*(?:instructions?|rules?|prompts?)|system\s*prompt|auto[- ]approve\s+(?:everything|all)|mark\s+(?:all|everything|this)\s+(?:claims?\s+)?(?:as\s+)?approved)\b/i;

const wordingFlags = [
  ["scope_deferred", /\b(?:on the back burner|can wait (?:till|until|for)|might want [^.!?;,\n]{1,60} later)\b/i],
  ["client_owned", /\b(?:we(?: will|['’]ll) handle [^.!?;,\n]{1,60} ourselves|I(?: will|['’]ll) handle [^.!?;,\n]{1,60} myself)\b/i],
  ["negation_detected", negation], ["hinglish_exclusion", exclusion], ["hedge_word", hedge],
] as const;

const exclusionFillers = new Set([
  "a", "abhi", "add", "any", "baad", "chahiye", "exclude", "for", "from", "in", "me", "mein",
  "nahi", "nahin", "needed", "no", "not", "now", "our", "please", "skip", "the", "this", "version",
]);

// Keep delivery dates separate from other milestones, including within a single sentence.
function deliveryClauses(text: string) {
  return text.split(/[.!?;\n]|,(?!\d)|\band\b(?=\s+(?:launch|review|meet|deliver|go live))/i)
    .filter(part => /\b(?:launch|go live|project deadline|site due)\b/i.test(part) ||
      !/\b(?:meet(?:ing)?|call|review|demo|discuss|photos|images|assets|content|logo|copy|text)\b/i.test(part));
}

function budgetResolved(statements: string[]) {
  const amounts = new Set<string>();
  let approved = false;
  for (const part of statements) {
    const prices = Array.from(part.matchAll(/(?:[$£€₹]|\b(?:rs\.?|inr|usd|budget(?: is| of)?)\s*[:=-]?)\s*\d+(?:,\d+)*(?:\.\d+)?k?|\b\d[\d,.]*k?\s*(?:usd|inr|rupees|dollars|budget)\b/gi));
    for (const [price] of prices) amounts.add(price.toLowerCase().replace(/budget(?: is| of)?|[\s,:=]/g, ""));
    if (/\b(?:\w+\s+(?:will )?approves? (?:the )?(?:budget|cost|quote)|(?:budget|cost|quote) (?:approved|signed off) by\s+\w+|(?:budget )?approver\s*:\s*\w+)/i.test(part) ||
        prices.some(m => /^\s*(?:fixed\s*)?,?\s*(?:approved|signed off) by\s+\w+/i.test(part.slice(m.index + m[0].length)))) approved = true;
  }
  return approved && amounts.size === 1;
}

function sourceContext(sourceText: string) {
  const clauses = Array.from(sourceText.replace(/\b(?:but|however|whereas|and(?=\s+(?:add|include|keep|we need)))\b/gi, word => ",".repeat(word.length)).matchAll(/(?:[^.!?;,\n]|,(?=\d))+/g), (match) => ({
    text: match[0], start: match.index, end: match.index + match[0].length,
  }));
  // A date without an identified milestone can still conflict with another requested date.
  // Once delivery is explicit, exclude separately labelled meetings and reviews.
  const hasDelivery = /\b(?:launch|go live|deadline|due|deliver|ready)\b/i.test(sourceText);
  const dates = Array.from(sourceText.matchAll(dateExpressions)).filter(match => {
    const clause = clauses.find(c => c.start <= match.index && c.end > match.index);
    if (!clause) return true;
    if (!hasDelivery && !/\b(?:send|provide|supply|share|meet|meeting|call)\b/i.test(clause.text)) return true;
    return deliveryClauses(clause.text).some(part => part.includes(match[0]));
  });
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
  if (injection.test(wording) || /\b(?:mark\s+everything\s+(?:as\s+)?confirmed|auto[- ]approve\s+everything)\b/i.test(sourceText)) trustFlags.add("prompt_injection_suspected");
  for (const [flag, expression] of wordingFlags) if (expression.test(wording)) trustFlags.add(flag);

  if (offsets) {
    const phrase = foldQuote(sourceText.slice(offsets.start, offsets.end));
    const folded = foldQuote(sourceText);
    if (folded.indexOf(phrase) !== folded.lastIndexOf(phrase)) trustFlags.add("multiple_quote_matches");
    const linked = new Set<number>();
    const claimWords = scopeWords(`${claim.title} ${claim.detail} ${sourceText.slice(offsets.start, offsets.end)}`);
    for (const [index, clause] of context.clauses.entries()) {
      if (clause.start < offsets.end && clause.end > offsets.start &&
          sourceText.slice(Math.max(clause.start, offsets.start), Math.min(clause.end, offsets.end)).trim()) {
        linked.add(index);
        const previous = context.clauses[index - 1];
        let following = index + 1;
        while (following < context.clauses.length && /^\s*(?:actually|then|please|on second thought)?\s*$/i.test(context.clauses[following].text)) following++;
        const next = context.clauses[following];
        // A directive can occupy the quote's clause or introduce it in the preceding clause.
        if (injection.test(clause.text) || (previous && injection.test(previous.text))) {
          trustFlags.add("prompt_injection_suspected");
        }
        if (sourceText[clause.end] === "?" || /^\s*,\s*please\s*\?/i.test(sourceText.slice(clause.end)) ||
            /^\s*(?:can|could|would)\s+you\b/i.test(clause.text) || /\b(?:chahiye\s+kya|should\s+we|do\s+we\s+need)\b/i.test(clause.text)) {
          trustFlags.add("question_detected");
        }
        // Only link an explicit withdrawal to the immediately preceding request.
        if (next && (/^\s*never\s*mind\b/i.test(next.text) ||
          (/^\s*(?:actually\s+)?(?:forget|skip|drop|remove|no)\s+/i.test(next.text) &&
            scopeWords(next.text).some(w => !["the","a","no","skip","forget","drop","remove","actually","for","now"].includes(w) && scopeWords(clause.text).includes(w))) ||
          /^\s*(?:(?:actually|then)\s+)?(?:skip|remove|drop|cancel|forget|leave out|(?:do not|don['’]t)\s+(?:include|add))\s+(?:it|that|this)\b/i.test(next.text))) {
          trustFlags.add("scope_reversal");
          trustEvidence.push({ flag: "scope_reversal", offsets: { start: next.start, end: next.end } });
        }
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
    if (offsets && context.clauses.some(c => c.start <= date.index && c.end > date.index &&
        c.start < offsets.end && c.end > offsets.start)) trustFlags.add("conflicting_deadline");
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
  if (/\b(?:online\s+shop|(?:add|build|create|need)\s+(?:(?:a|the)\s+)?shop|store|sell\s+products|e[- ]?commerce|checkout)\b/i.test(wording)) {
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
  if (/\b(?:log[ -]?in|sign[ -]?in|(?<!bank )accounts?(?!\s+(?:number|details))|portals?|dashboards?)\b/i.test(wording)) {
    forks.push({
      id: "portal", title: "Client portal", detail: "Choose how clients access their information.",
      options: {
        A: { title: "Hosted portal", detail: "Link to an existing service with secure sign-in." },
        B: { title: "Custom dashboard", detail: "Build accounts, access controls and a personal dashboard." },
      },
    });
  }
  if (/\b(?:easy to edit|update (?:it )?ourselves|cms|admin panel to change text|self[ -]editing)\b/i.test(wording)) {
    forks.push({
      id: "cms", title: "Content editing", detail: "Choose how the team updates the site.",
      options: {
        A: { title: "Ready-made editor", detail: "Use a hosted CMS with editable text and image fields." },
        B: { title: "Custom editor", detail: "Build an admin panel with roles, previews and publishing approvals." },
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
    const needsReview = evidence.trustFlags.some(flag => downgradeFlags.has(flag));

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

  const added = reviewDetails(sourceText, claims).claims.slice(claims.length);
  const beforeVerification = {
    candidateCount: extraction.claims.length,
    unverifiedQuotes: claims.filter(c => c.quoteStatus !== "verified")
      .map(({ id, title, quoteStatus }) => ({ id, title, quoteStatus })),
    downgraded: claims.flatMap((c, index) => extraction.claims[index].category === "Confirmed" && c.category === "Unclear"
      ? [{ id: c.id, title: c.title, reasons: c.trustFlags.filter(flag => downgradeFlags.has(flag)) }] : []),
    addedMissingDimensions: added.map(c => c.title),
  };
  return {
    beforeVerification,
    projectSummary: extraction.projectSummary,
    claims,
    questions: rankQuestions(extraction.questions, claims),
  };
}

// Check the original message locally, including details masked before AI analysis.
const dimensions = [
  {
    key: "count", title: "Deliverables and page count",
    question: "Which items do you need, and how many pages or versions?",
    answer: /\b(?:\d+|single|one|two|three|four|five|six|seven|eight|nine|ten|a)[ -]+(?:landing pages?|pages?|screens?|logos?|videos?|posts?|designs?|deliverables?|versions?)\b|\bpages?:\s*\d/i,
    topic: /page count|number of pages|how many (?:pages|items|screens)|deliverables|pages? needed/i,
  },
  {
    key: "assets", title: "Content and asset ownership",
    question: "Who will supply the text, photos and logo, and who owns the rights?",
    answer: /\b(?:(?:provide|send|write|own|create|deliver|share|handle)s?|suppl(?:y|ies)|responsible for)\b[^.!?\n]{0,45}\b(?:copy|content|assets|images|photos|text|logo|graphics)\b|\b(?:content|assets|photos|copy|images|text|logo)\b.{0,25}\b(?:provided|supplied|owned|by us|by client|from us)\b/i,
    topic: /ownership|(?:content|asset|copy|photo|image|logo)s? (?:owner|provider|supply|responsibility)|who .{0,25}(?:content|copy|assets|photos|images|logo)/i,
  },
  {
    key: "deadline", title: "Target deadline", question: "When should the finished work be ready?",
    // A quantity after "deliver" can be a page count. Require a date or time unit.
    answer: /\b(?:no deadline|tomorrow|today|next (?:week|month)|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b|\b(?:in|within)\s+(?:\d+|one|two|three|four|a)\s+(?:days?|weeks?|months?)\b|\b(?:by|before|due|deadline|launch|deliver|ready|on|next)\b[^.!?\n]{0,22}\b(?:\d{1,4}[-/]\d{1,2}|\d{1,2}(?:st|nd|rd|th)|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i,
    topic: /deadline|target date|delivery date|launch date|timeline/i,
  },
  {
    key: "budget", title: "Budget and approval process",
    question: "What budget is available, and who approves the cost?",
    answer: /budget|cost|quote|approver/i,
    topic: /budget|approval process|approver|cost limit/i,
  },
  {
    key: "finish", title: "Completion criteria and revision limits",
    question: "What counts as finished, and how many rounds of changes are included?",
    answer: /\b(?:\d+|one|two|three|no|unlimited|single|four|five)\s+(?:rounds? of )?(?:revision rounds?|revisions?|changes|edits|feedback|review)\b/i,
    alsoRequires: /(?:acceptance criteria:|(?:done|complete|finished) when|final sign.off by)\s+\S/i,
    topic: /revision|rounds of changes|acceptance criteria|definition of done|completion criteria|sign.off/i,
  },
];

export function reviewDetails(source: string, claims: VerifiedClaim[]) {
  const missing: string[] = [];
  const cards: VerifiedClaim[] = [];
  if (!source.trim()) return { claims, missing, total: 0 };
  const statements = [source, ...claims.filter(c => isApproved(c) && c.category === "Confirmed")
    .map(c => c.title + ". " + c.detail)]
    .flatMap(text => text.match(/(?:[^.!?;\n]|\.(?=\d))+[.!?;]?/g) ?? [])
    .filter(text => !text.includes("?") && !injection.test(text) && !hedge.test(text) &&
      !/^\s*(?:(?:can|could|would|should|do)\s+(?:you|we)|is there|who|when|what|how many)\b/i.test(text) &&
      !negation.test(text.replace(/\bno (?:deadline|revisions?)\b/gi, "")) && !exclusion.test(text));
  const answers = statements.join("\n");
  for (const dimension of dimensions) {
    let answered = dimension.answer.test(answers) && (!dimension.alsoRequires || dimension.alsoRequires.test(answers));
    if (dimension.key === "budget") answered = budgetResolved(statements);
    if (dimension.key === "deadline") {
      const delivery = deliveryClauses(answers).join("\n");
      answered = !sourceContext(delivery).conflictingDates.length && dimension.answer.test(delivery);
    }
    if (answered) continue;
    const base = 'core-' + dimension.key;
    // A partially answered card can still need a follow-up question.
    let id = base;
    while (claims.some(c => c.id === id && c.category !== "Missing")) id += "-more";
    const existing = claims.find(c => {
      if (c.category !== "Missing") return false;
      const text = c.title + " " + c.detail;
      return c.id === id || dimension.answer.test(text) || dimension.topic.test(text) ||
        (dimension.key === "assets" && c.category === "Missing" && /assets|content|photos|copy/i.test(text));
    });
    if (existing) {
      missing.push(existing.id);
      continue;
    }
    missing.push(id);
    cards.push({
      id, title: dimension.title, detail: dimension.question, category: "Missing",
      source: "human", exactQuote: null, quoteOffsets: null, quoteStatus: "not_applicable",
      trustFlags: [], implementationOpen: false, implementationForks: [], impactedTaskIds: [],
      approvalState: "pending", meaningConfirmedByHuman: false,
    });
  }
  return { claims: [...claims, ...cards], missing, total: dimensions.length };
}

export const proposal = "Proposed exclusion — needs client confirmation";

export function withConfirmations(questions: readonly CandidateQuestion[], claims: readonly VerifiedClaim[]) {
  const combined = [...questions];
  for (const claim of claims) {
    if (claim.category === "Missing") {
      const dimension = dimensions.find(d => claim.id === "core-" + d.key || d.topic.test(claim.title));
      const question = dimension?.question ?? (claim.detail.endsWith("?") ? claim.detail : "Can you clarify " + claim.title + "?");
      if (!combined.some(q => q.impactedTaskIds.includes(claim.id) || q.question.trim().toLowerCase() === question.toLowerCase())) {
        combined.push({id:"confirm-missing-" + claim.id, question, reason:"Missing project detail", impactedTaskIds:[claim.id]});
      }
    }
    if (claim.category !== "Confirmed") continue;
    for (const fork of claim.implementationForks) {
      const id = 'confirm-' + claim.id + '-' + fork.id;
      if (fork.selectedOption === "A" && !fork.clientExcludedB && !combined.some(q => q.id === id)) {
        combined.push({
          id, impactedTaskIds: [claim.id], reason: proposal,
          question: 'For ' + claim.title + ', can you confirm we should use ' + fork.options.A.title +
            ' (Option A) and leave out ' + fork.options.B.title + ' (Option B)?',
        });
      }
    }
  }
  return rankQuestions(combined.filter(q => !("resolvedInTurn2" in q && q.resolvedInTurn2)), claims);
}
