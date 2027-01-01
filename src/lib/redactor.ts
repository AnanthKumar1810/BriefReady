export type FindingType = "phone" | "email" | "upi" | "api_key" | "budget" | "bank_account";

export type RedactionOptions = Partial<Record<FindingType, boolean>> & {
  /** Budget and bank account detection is opt-in. Individual toggles take precedence. */
  financial?: boolean;
};

export type RedactionFinding = {
  id: string;
  type: FindingType;
  original: string;
  placeholder: string;
  start: number;
  end: number;
};

type Match = Pick<RedactionFinding, "type" | "start" | "end">;

// Put more specific patterns first when two findings start at the same position.
const patterns: ReadonlyArray<readonly [FindingType, RegExp]> = [
  ["api_key", /(?<![\w-])(?:sk-(?:proj-|ant-|live-|test-)?[\w-]{16,}|(?:sk|rk)_(?:live|test)_[\w-]{12,}|(?:gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{12,}|AQ\.[\w-]{32,}|AIza[\w-]{35}|(?:AKIA|ASIA)[A-Z0-9]{16}|eyJ[\w-]+\.[\w-]+\.[\w-]+)(?![\w-])/g],
  ["api_key", /\b(?:[\w-]+[_-])?(?:api[ _-]*key|access[ _-]*token|auth[ _-]*token|token|client[ _-]*secret|secret[ _-]*key)\s*[:=]\s*["']?([a-z0-9_./+=-]{7,}[a-z0-9_/+=-])/gi],
  ["api_key", /\bbearer[ \t]+([a-z0-9_./+=-]{7,}[a-z0-9_/+=-])/gi],
  ["upi", /(?<![\w.+@-])[a-z0-9][a-z0-9._+-]{0,63}@(?:upi|okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|ptyes|pthdfc|ptsbi|ptaxis|apl|waaxis|wahdfcbank|waicici|wasbi|axisbank|icici|sbi|hdfcbank|kotak|airtel|freecharge|ikwik|fbl|naviaxis|superyes|tapicici|yesbankltd|[a-z]{4}0[a-z0-9]{6})(?![\w@-]|\.[a-z0-9])/gi],
  ["email", /(?<![\w.%+@-])[a-z0-9._%+-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,8}\.[a-z]{2,63}(?![\w@-]|\.[a-z0-9])/gi],
  ["bank_account", /\b(?:(?:bank[ \t]+)?(?:account|a\s*\/\s*c|acct)(?:[ \t]+(?:number|no\.?|#))?)[ \t]*[:#=-]?[ \t]*([0-9](?:[ \t-]?[0-9]){8,17})(?![ \t-]*[0-9])/gi],
  ["budget", /\b(?:budget|project[ \t]+cost)[ \t]*(?:[:=~-][ \t]*|(?:is|of)[ \t]+)?((?:(?:₹|\$|€|£|INR\b|USD\b|EUR\b|GBP\b|Rs\.?)[ \t]*)?\d+(?:,\d{2,3})*(?:\.\d+)?(?:[ \t]*(?:k|lakhs?|lacs?|crores?|million|thousand)\b)?)(?!\w|[.,]\d)/gi],
  ["budget", /(?<![\w])(?:₹|\$|€|£|INR\b|USD\b|EUR\b|GBP\b|Rs\.?)[ \t]*\d+(?:,\d{2,3})*(?:\.\d+)?(?:[ \t]*(?:k|lakhs?|lacs?|crores?|million|thousand)\b)?(?![\w])/gi],
  ["phone", /(?<![\w@+])(?:(?:\+|00)[1-9]\d{0,2}[ \t.-]?)?(?:\(\d{2,4}\)|\d)(?:[ \t.-]?\d){6,14}(?!\w|[ \t.-]?\d)/g],
];

function looksLikePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (value.startsWith("+") || value.startsWith("00")) {
    const length = value.startsWith("00") ? digits.length - 2 : digits.length;
    return length >= 8 && length <= 15;
  }
  return /^(?:(?:0|91)?[6-9]\d{9}|[2-9]\d{2}[2-9]\d{6}|1[2-9]\d{2}[2-9]\d{6})$/.test(digits) ||
    (/^\(\d{2,4}\)|^\d{2,4}[ -]/.test(value) && !value.includes(".") && digits.length >= 10 && digits.length <= 12);
}

function isEnabled(type: FindingType, options: RedactionOptions) {
  return options[type] ??
    (type === "budget" || type === "bank_account" ? options.financial ?? false : true);
}

export function detectAndRedactPii(text: string, options: RedactionOptions = {}) {
  const matches: Match[] = [];
  for (const [type, pattern] of patterns) {
    // A fresh expression keeps each call independent. The first group, when present, is the value.
    for (const match of text.matchAll(new RegExp(pattern.source, pattern.flags + "d"))) {
      const range = match.indices?.[1] ?? match.indices?.[0];
      if (!range) continue;
      const [start, end] = range;
      if (type === "phone" && !looksLikePhone(match[0])) continue;
      matches.push({ type, start, end });
    }
  }
  matches.sort((a, b) => a.start - b.start || b.end - a.end);

  const findings: RedactionFinding[] = [];
  const pieces: string[] = [];
  const occupied = new Set(text.match(/\[[A-Z_]+_\d+\]/g));
  let nextId = 1;
  let coveredUntil = 0;
  let copiedUntil = 0;
  for (const { type, start, end } of matches) {
    if (start < coveredUntil) continue;
    // Reserve recognized spans even when disabled, so a second detector cannot relabel them.
    coveredUntil = end;
    if (!isEnabled(type, options)) continue;

    let id: string;
    let placeholder: string;
    do {
      id = String(nextId++);
      placeholder = `[${type.toUpperCase()}_${id}]`;
    } while (occupied.has(placeholder));

    findings.push({ id, type, original: text.slice(start, end), placeholder, start, end });
    pieces.push(text.slice(copiedUntil, start), placeholder);
    copiedUntil = end;
  }

  pieces.push(text.slice(copiedUntil));
  return { redactedText: pieces.join(""), findings };
}
