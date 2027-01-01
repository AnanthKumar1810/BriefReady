import { sameScopeWord, scopeWords } from "../src/lib/scope-words";

function includesScope(text: string, aliases: string[][]) {
  const words = scopeWords(text);
  return aliases.some((alias) => alias.length > 0 && words.some((_, start) =>
    start + alias.length <= words.length && alias.every((word, index) => sameScopeWord(word, words[start + index])),
  ));
}

export function matchesExcludedScope(
  claim: { title: string; detail: string; exactQuote: string | null },
  exclusion: { scope: string; sourceQuote: string; aliases: string[] },
) {
  const aliases = [exclusion.scope, ...exclusion.aliases].map(scopeWords);
  if (includesScope(claim.title, aliases) || includesScope(claim.detail, aliases)) return true;

  const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  const quote = normalize(claim.exactQuote ?? "");
  const groundTruth = normalize(exclusion.sourceQuote);
  return Boolean(quote) && (quote.includes(groundTruth) ||
    (groundTruth.includes(quote) && includesScope(quote, aliases)));
}
