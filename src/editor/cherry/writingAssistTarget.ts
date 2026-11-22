import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorState, Text, Transaction } from '@codemirror/state';
import { cherryFenceLanguageOptions } from '../cherryCodeLanguageOptions';
import { liveFrontMatter } from '../liveFrontMatter';

const opener = /^```([a-z\d+#-]{0,32})$/i;

const metadataEnds = new WeakMap<Text, number>();
export function inWritingMetadata(state: EditorState, from: number) {
  let end = metadataEnds.get(state.doc);
  if (end === undefined) {
    const metadata = liveFrontMatter(state);
    end = metadata?.closed ? metadata.to : -1;
    metadataEnds.set(state.doc, end);
  }
  return from <= end;
}

function caretLine(state: EditorState) {
  const { main, ranges } = state.selection;
  if (ranges.length !== 1 || !main.empty || state.readOnly) return null;
  const line = state.doc.lineAt(main.head);
  return main.head === line.to ? line : null;
}

// Only consider lines outside top-level blocks; use one character of lookahead
// at a line boundary so the parser has actually seen the next block/container.
export function emptyWritingLine(state: EditorState) {
  const line = caretLine(state);
  if (!line || line.length || inWritingMetadata(state, line.from)) return null;
  const tree = ensureSyntaxTree(state, Math.min(line.to + 1, state.doc.length), 20);
  if (!tree) return null;
  const at = tree.resolve(line.from, 0);
  if (at.name !== 'Document') return null;
  if (line.from === state.doc.length && line.number > 1) {
    // An unclosed fence/HTML block can end at the EOF cursor without containing it.
    const prior = tree.resolve(line.from, -1);
    if (prior.name !== 'Document' && prior.to === line.from) return null;
  }
  return line;
}

export function fenceWritingLine(state: EditorState) {
  const line = caretLine(state);
  const match = line && opener.exec(line.text);
  if (!line || !match || inWritingMetadata(state, line.from)) return null;
  const tree = ensureSyntaxTree(state, Math.min(line.to + 1, state.doc.length), 20);
  const mark = tree?.resolveInner(line.from + 1, 1);
  const fence = mark?.parent;
  if (mark?.name !== 'CodeMark' || mark.from !== line.from || mark.to !== line.from + 3 ||
      fence?.name !== 'FencedCode' || fence.from !== line.from || fence.parent?.name !== 'Document') return null;
  return { line, query: match[1]! };
}

/** Arm only on typing the third backtick, not on navigation, paste, replay or IME. */
export function nextWritingFence(armed: number | null, transactions: readonly Transaction[]) {
  for (const tx of transactions) {
    if (!tx.docChanged) {
      if (!tx.startState.selection.eq(tx.state.selection)) armed = null;
      continue;
    }
    const before = caretLine(tx.startState);
    const after = caretLine(tx.state);
    if (!before || !after || before.from !== after.from || tx.isUserEvent('input.type.compose') ||
        !(tx.isUserEvent('input.type') || armed !== null && tx.isUserEvent('delete.backward'))) {
      armed = null;
      continue;
    }
    let local = true;
    tx.changes.iterChangedRanges((from, to) => { if (from < before.from || to > before.to) local = false; });
    if (!local) { armed = null; continue; }
    const from = after.from;
    if (before.text === '``' && after.text === '```' && tx.changes.touchesRange(before.to) && tx.isUserEvent('input.type')) armed = from;
    else if (armed !== from || !opener.test(after.text)) armed = null;
  }
  return armed;
}

export function writingFenceOptions(query: string) {
  return cherryFenceLanguageOptions.filter(language => language.startsWith(query.toLowerCase()));
}
