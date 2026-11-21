import type { SearchRange } from './markdownSearchQuery';

export const regexSearchLimit = { text: 262144, pattern: 512, matches: 10000, timeMs: 750 } as const;
export type RegexSearchRequest = { text: string; pattern: string; caseSensitive: boolean };
export type RegexSearchResult =
  | { kind: 'matches'; matches: SearchRange[] }
  | { kind: 'invalid' | 'zero_width' | 'limit' | 'timeout' | 'cancelled' | 'unavailable' };

/** Only run untrusted expressions in the disposable worker. The caller owns its wall-clock budget. */
export function scanRegex({ text, pattern, caseSensitive }: RegexSearchRequest): RegexSearchResult {
  if (text.length > regexSearchLimit.text || pattern.length > regexSearchLimit.pattern) return { kind: 'limit' };
  if (!pattern) return { kind: 'matches', matches: [] };
  let regex;
  try {
    regex = new RegExp(pattern, caseSensitive ? 'gu' : 'giu');
  } catch {
    return { kind: 'invalid' };
  }
  const matches: SearchRange[] = [];
  for (const match of text.matchAll(regex)) {
    if (match[0].length === 0) return { kind: 'zero_width' };
    if (matches.length >= regexSearchLimit.matches) return { kind: 'limit' };
    matches.push({ from: match.index, to: match.index + match[0].length });
  }
  return { kind: 'matches', matches };
}
