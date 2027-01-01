export function scopeWords(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function plural(word: string) {
  if (!/^[a-z]{3,}$/.test(word)) return word;
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(?:ch|sh|s|x|z)$/.test(word)) return `${word}es`;
  return `${word}s`;
}

export function sameScopeWord(left: string, right: string) {
  return left === right || plural(left) === right || plural(right) === left;
}
