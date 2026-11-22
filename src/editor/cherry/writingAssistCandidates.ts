// Candidate order/labels adapted from Cherry 0.11.13 SuggestList.js, Copyright (C) 2021 Tencent, Apache-2.0.
import { ensureSyntaxTree } from '@codemirror/language';
import { Text, type EditorState, type Transaction } from '@codemirror/state';
import { emptyWritingLine, inWritingMetadata } from './writingAssistTarget';

export type WritingOption = { label: string; insert: string; caret?: number; selectTo?: number; icon?: string };
export type WritingCandidate = { kind: 'slash' | 'punctuation'; from: number; token: string; block: boolean };
const slash = /^\/([a-z\d -]{0,32})$/i;
const link: WritingOption = { label: '超链接', insert: '[标题](https://example.com)', caret: 1, selectTo: 3, icon: 'link' };
const code: WritingOption = { label: '代码块', insert: '```\n\n```\n', caret: 4, icon: 'code' };
const math: WritingOption = { label: '块级公式', insert: '$$\n\n$$\n', caret: 3 };
const commands = [
  ['head1 heading1', { label: '一级标题', insert: '# ', icon: 'h1' }],
  ['head2 heading2', { label: '二级标题', insert: '## ', icon: 'h2' }],
  ['head3 heading3', { label: '三级标题', insert: '### ', icon: 'h3' }],
  ['table', { label: '表格', insert: '| 标题 | 标题 |\n| --- | --- |\n| 内容 | 内容 |\n', caret: 2, icon: 'table' }],
  ['code', { ...code, label: '代码', icon: 'inlineCode' }],
  ['link', link],
  ['checklist task', { label: '清单', insert: '- [ ] ', icon: 'checklist' }],
  ['panel tips info warning danger success', { label: '面板', insert: '> [!NOTE]\n> 内容\n', caret: 12, selectTo: 14, icon: 'tips' }],
] as const satisfies readonly (readonly [string, WritingOption])[];
const pairs = (full: string, half: string): WritingOption[] => [
  { label: half, insert: half, caret: 1 }, { label: full, insert: full, caret: 1 },
];
const replace = (text: string): WritingOption => ({ label: text, insert: text });
const punctuation = new Map<string, WritingOption[]>([
  ['、', [replace('/'), replace('\\')]],
  ['“', [replace('"'), ...pairs('“”', '""')]], ['”', [replace('"'), ...pairs('“”', '""')]],
  ['【', [replace('['), ...pairs('【】', '[]'), link]], ['】', [replace(']'), ...pairs('【】', '[]'), link]],
  ['（', [replace('('), ...pairs('（）', '()')]], ['）', [replace(')'), ...pairs('（）', '()')]],
  ['《', [replace('<'), ...pairs('《》', '<>')]], ['》', [replace('>'), ...pairs('《》', '<>')]],
  ['···', [replace('`')]],
]);
export const writingPunctuationCommit = (text: string) => punctuation.has(text) || ['$', '¥', '￥', '`', '``'].includes(text);

function proseAt(state: EditorState, at: number) {
  const line = state.doc.lineAt(at);
  if (inWritingMetadata(state, line.from)) return false;
  const tree = ensureSyntaxTree(state, Math.min(line.to + 1, state.doc.length), 20);
  if (!tree) return false;
  for (let node = tree.resolveInner(at, -1); node.parent; node = node.parent) {
    if (/^(?:FencedCode|CodeBlock|InlineCode|Link|Image|Autolink|URL|HTMLBlock|HTMLTag|Comment|ProcessingInstruction)$/u.test(node.name)) return false;
  }
  return !/(?:https?:\/\/|www\.)[^\s]*$/iu.test(state.sliceDoc(line.from, at));
}
function cursor(state: EditorState) {
  const { main, ranges } = state.selection;
  return ranges.length === 1 && main.empty && !state.readOnly ? main.head : null;
}

/** Arming from a real typed transaction, never from navigation, paste, or undo. */
export function nextWritingCandidate(active: WritingCandidate | null, transactions: readonly Transaction[]) {
  for (const tx of transactions) {
    if (!tx.docChanged) {
      if (!tx.startState.selection.eq(tx.state.selection)) active = null;
      continue;
    }
    const before = cursor(tx.startState), after = cursor(tx.state);
    const typing = tx.isUserEvent('input.type') && !tx.isUserEvent('input.type.compose');
    const deleting = tx.isUserEvent('delete.backward');
    if (before === null || after === null || !(typing || deleting)) { active = null; continue; }
    const startLine = tx.startState.doc.lineAt(before), line = tx.state.doc.lineAt(after);
    let local = true, changes = 0;
    tx.changes.iterChangedRanges((from, to, fromB, toB) => {
      changes++;
      if (to !== before || from < startLine.from || toB !== after || fromB !== from) local = false;
    });
    if (!local || changes !== 1 || line.from !== startLine.from) { active = null; continue; }
    if (active?.kind === 'slash' && active.from === line.from && after === line.to && slash.test(line.text)) continue;
    if (typing && line.text === '/' && after === line.to && emptyWritingLine(tx.startState)) {
      active = { kind: 'slash', from: line.from, token: '/', block: true };
      continue;
    }
    const appended = after > before ? tx.state.sliceDoc(before, after) : '';
    const suffix = tx.state.sliceDoc(Math.max(line.from, after - 3), after);
    const token = appended === '`' ? (suffix.endsWith('```') ? '' : suffix.endsWith('``') ? '``' : '`') :
      appended === '·' && suffix === '···' ? suffix : appended;
    if (!typing || !writingPunctuationCommit(token) || !tx.state.sliceDoc(line.from, after).endsWith(token)) { active = null; continue; }
    const from = after - token.length;
    const followTick = token === '``' && active?.token === '`' && active.from === from;
    if (!followTick && !proseAt(tx.startState, from)) { active = null; continue; }
    active = { kind: 'punctuation', from, token, block: followTick ? active!.block : !!emptyWritingLine(tx.startState) };
  }
  return active;
}

export function committedWritingCandidate(before: EditorState, from: number, token: string, after: EditorState): WritingCandidate | null {
  if (!writingPunctuationCommit(token) || cursor(before) !== from || cursor(after) !== from + token.length ||
      after.doc.length !== before.doc.length + token.length || after.sliceDoc(from, from + token.length) !== token ||
      !after.doc.replace(from, from + token.length, Text.empty).eq(before.doc) || !proseAt(before, from)) return null;
  return { kind: 'punctuation', from, token, block: !!emptyWritingLine(before) };
}

export function candidateOptions(state: EditorState, target: WritingCandidate) {
  const head = cursor(state);
  if (head === null || head <= target.from) return null;
  const input = state.sliceDoc(target.from, head);
  if (target.kind === 'slash') {
    const match = slash.exec(input), line = state.doc.lineAt(head);
    if (!match || line.from !== target.from || line.to !== head) return null;
    const query = match[1]!.toLowerCase();
    return { input, label: '斜杠命令', options: commands.filter(([key, option]) =>
      key.split(' ').some(keyword => keyword.startsWith(query)) || option.label.startsWith(query)).map(([, option]) => option) };
  }
  if (input !== target.token) return null;
  const tick = input === '`' || input === '``';
  const money = input === '$' || input === '¥' || input === '￥';
  const options: WritingOption[] = tick ? [{ label: '行内代码', insert: '``', caret: 1 }, ...(target.block ? [code] : [])] :
    money ? [...(input === '￥' ? [replace('$')] : []), { label: '行内公式', insert: '$$', caret: 1 }, ...(target.block ? [math] : [])] :
    [...(punctuation.get(input) ?? []), ...(input === '、' && target.block ? commands.map(([, option]) => option) : [])];
  return { input, label: '标点候选', options: options.filter(option => option.insert !== input || option.caret !== undefined) };
}
