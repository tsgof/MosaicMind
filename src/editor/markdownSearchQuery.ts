import type { EditorState } from '@codemirror/state';
import { getSearchQuery, SearchQuery } from '@codemirror/search';

export type SearchRange = { from: number; to: number };
export const searchSelectionLimit = 1000;

export function literalQuery(search: string, replace = '', caseSensitive = false, wholeWord = false) {
  return new SearchQuery({
    search,
    replace,
    literal: true,
    caseSensitive,
    wholeWord,
    // The CM cursor's NFKD normalization must not widen the replaceable range.
    test: (match) => (caseSensitive ? match === search : match.toLowerCase() === search.toLowerCase()),
  });
}

export function literalMatches(state: EditorState, query = getSearchQuery(state), limit = Infinity) {
  const matches: SearchRange[] = [];
  if (query.valid) {
    const cursor = query.getCursor(state);
    for (let next = cursor.next(); !next.done && matches.length < limit; next = cursor.next()) matches.push(next.value);
  }
  return matches;
}

export function matchSummary(state: EditorState) {
  const matches = literalMatches(state),
    selection = state.selection.main;
  return {
    matches,
    current: matches.findIndex((match) => match.from === selection.from && match.to === selection.to) + 1,
  };
}
