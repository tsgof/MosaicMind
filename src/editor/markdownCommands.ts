import { EditorSelection, Transaction, type EditorState, type StateCommand, type TransactionSpec } from '@codemirror/state';
import { indentLess, indentMore, isolateHistory } from '@codemirror/commands';
import { syntaxTree, ensureSyntaxTree } from '@codemirror/language';

export type MarkdownCommand = 'heading' | 'bold' | 'italic' | 'strike' | 'inlineCode' | 'fence' | 'quote' | 'ordered' | 'bullet' | 'task' | 'rule' | 'link' | 'table';
export const formatActions: readonly { id: MarkdownCommand; label: string; text: string; shortcut?: string }[] = [
  { id: 'heading', label: '标题', text: 'H' }, { id: 'bold', label: '加粗', text: 'B', shortcut: 'Ctrl+B' },
  { id: 'italic', label: '斜体', text: 'I', shortcut: 'Ctrl+I' }, { id: 'strike', label: '删除线', text: 'S̶' },
  { id: 'inlineCode', label: '行内代码', text: '` `' }, { id: 'fence', label: '代码围栏', text: '```' },
  { id: 'quote', label: '引用', text: '❯' }, { id: 'ordered', label: '有序列表', text: '1.' },
  { id: 'bullet', label: '无序列表', text: '•' }, { id: 'task', label: '任务列表', text: '☑' },
  { id: 'rule', label: '分隔线', text: '―' }, { id: 'link', label: '插入链接', text: '链接' }, { id: 'table', label: '插入表格', text: '表格' },
];

function codeAt(state: EditorState, position: number) {
  for (let node = syntaxTree(state).resolveInner(position, 1); node; node = node.parent!) {
    if (['FencedCode', 'CodeBlock', 'InlineCode', 'HTMLBlock'].includes(node.name)) return true;
  }
  return false;
}
const longestTicks = (value: string) => { let longest = 0; for (const match of value.matchAll(/`+/g)) longest = Math.max(longest, match[0].length); return longest; };
const annotate = (spec: TransactionSpec): TransactionSpec => ({ ...spec, scrollIntoView: true,
  annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.format')] });

/** Local changes only. Source history records the corresponding original line separators. */
export function markdownCommand(id: MarkdownCommand, headingLevel?: number): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false;
    if (['heading', 'quote', 'ordered', 'bullet', 'task', 'rule', 'fence'].includes(id)) {
      if (!ensureSyntaxTree(state, Math.max(...state.selection.ranges.map(range => range.to)), 50)) return false;
      const lines = new Set<number>();
      for (const range of state.selection.ranges) {
        const end = state.doc.lineAt(range.to).number;
        for (let n = state.doc.lineAt(range.from).number; n <= end; n++) {
          if (range.to > range.from && n === end && state.doc.line(n).from === range.to) continue;
          lines.add(n);
        }
      }
      const changes: { from: number; to?: number; insert: string }[] = [];
      const selectedLines = [...lines].sort((a, b) => a - b).filter(n => !codeAt(state, state.doc.line(n).from + Math.min(1, state.doc.line(n).length)));
      if (!selectedLines.length) return false;
      if (id === 'fence') {
        const groups: number[][] = [];
        for (const n of selectedLines) {
          if (groups.at(-1)?.at(-1) === n - 1) groups.at(-1)!.push(n); else groups.push([n]);
        }
        const fenced: { from: number; to: number; opening: number }[] = [];
        for (const group of groups) {
          const from = state.doc.line(group[0]!).from, to = state.doc.line(group.at(-1)!).to;
          const delimiter = '`'.repeat(Math.max(3, longestTicks(state.sliceDoc(from, to)) + 1));
          const opening = delimiter + '\n', closing = '\n' + delimiter;
          fenced.push({ from, to, opening: opening.length });
          if (from === to) changes.push({ from, insert: opening + closing });
          else changes.push({ from, insert: opening }, { from: to, insert: closing });
        }
        const set = state.changes(changes);
        const position = (pos: number) => {
          const block = fenced.find(block => pos >= block.from && pos <= block.to);
          return block?.from === block?.to && block ? set.mapPos(pos, -1) + block.opening : set.mapPos(pos, block?.to === pos ? -1 : 1);
        };
        dispatch(state.update(annotate({ changes: set, selection: EditorSelection.create(state.selection.ranges.map(range => EditorSelection.range(position(range.anchor), position(range.head))), state.selection.mainIndex) })));
        return true;
      } else {
        let number = 0;
        for (const n of selectedLines) {
          const line = state.doc.line(n);
          const match = /^([ \t]*(?:>[ \t]*)*)(.*)$/.exec(line.text)!;
          const prefix = match[1]!, body = match[2]!, from = line.from + prefix.length;
          if (id === 'rule') { changes.push({ from: line.from, insert: '\n---\n\n' }); continue; }
          if (id === 'quote') {
            const quote = /^([ \t]*)> ?/.exec(line.text);
            changes.push(quote ? { from: line.from + quote[1]!.length, to: line.from + quote[0].length, insert: '' } : { from: line.from + /^[ \t]*/.exec(line.text)![0].length, insert: '> ' });
            continue;
          }
          const marker = id === 'heading' ? /^(#{1,6})[ \t]+/.exec(body) : /^(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/.exec(body);
          const replacement = id === 'heading' ? '#'.repeat(headingLevel ?? (marker ? marker[1]!.length % 6 + 1 : 1)) + ' ' : id === 'ordered' ? `${++number}. ` : id === 'task' ? '- [ ] ' : '- ';
          changes.push({ from, to: from + (marker?.[0].length ?? 0), insert: replacement });
        }
      }
      const set = state.changes(changes);
      dispatch(state.update(annotate({ changes: set, selection: state.selection.map(set, 1) })));
      return true;
    }
    const spec = state.changeByRange(range => {
      const text = state.sliceDoc(range.from, range.to);
      let left: string, right: string, placeholder: string;
      if (id === 'table') {
        const table = `| ${text.replace(/\|/g, '\\|').replace(/\n/g, ' ') || '列 1'} | 列 2 |\n| --- | --- |\n| 内容 | 内容 |`;
        left = (range.from && state.sliceDoc(range.from - 1, range.from) !== '\n' ? '\n\n' : '') + table;
        right = '\n\n';
        return { changes: { from: range.from, to: range.to, insert: left + right }, range: EditorSelection.cursor(range.from + left.length) };
      }
      if (id === 'link') { left = '['; right = '](https://example.com)'; placeholder = '链接文字'; }
      else {
        const marker = id === 'bold' ? '**' : id === 'italic' ? '*' : id === 'strike' ? '~~' : '`'.repeat(longestTicks(text) + 1);
        if (text.startsWith(marker) && text.endsWith(marker) && text.length > marker.length * 2) {
          const start = range.from, end = range.to - marker.length * 2;
          return { changes: [{ from: range.from, to: range.from + marker.length, insert: '' }, { from: range.to - marker.length, to: range.to, insert: '' }],
            range: EditorSelection.range(range.anchor > range.head ? end : start, range.anchor > range.head ? start : end) };
        }
        if (state.sliceDoc(Math.max(0, range.from - marker.length), range.from) === marker && state.sliceDoc(range.to, range.to + marker.length) === marker) {
          return { changes: [{ from: range.from - marker.length, to: range.from, insert: '' }, { from: range.to, to: range.to + marker.length, insert: '' }],
            range: EditorSelection.range(range.anchor - marker.length, range.head - marker.length) };
        }
        const pad = id === 'inlineCode' && (/^`|`$/.test(text) || (/^ | $/.test(text) && /[^ ]/.test(text))) ? ' ' : '';
        left = marker + pad; right = pad + marker;
        placeholder = id === 'inlineCode' ? '代码' : '文字';
      }
      const insert = text || placeholder;
      const from = range.from + left.length, to = from + insert.length;
      return { changes: range.empty ? { from: range.from, insert: left + insert + right } : [{ from: range.from, insert: left }, { from: range.to, insert: right }],
        range: EditorSelection.range(range.anchor > range.head ? to : from, range.anchor > range.head ? from : to) };
    });
    dispatch(state.update(annotate(spec)));
    return true;
  };
}

export interface TabBehavior { onList: 'demote' | 'indent'; unit: string }

const tabLine = /^([ \t]*)((?:>[ \t]?)*)(.*)$/;
const tabListMarker = /^(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/;

function previousIndentWidth(width: string, unit: string): number {
  const step = unit === '\t' ? 1 : unit.length;
  return Math.max(0, Math.ceil(width.length / step) - 1) * step;
}

/**
 * Tab：列表行降级（VSCode 语义）、引用行加深一层引用；Shift+Tab 反向（列表行升级、引用行减一层）。
 * 其余行退化为普通缩进 / 反缩进；tabOnList='indent' 时全部按普通缩进处理。代码块内恒为普通缩进。
 */
export function markdownTab(shift: boolean, behavior: () => TabBehavior): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false;
    const { onList, unit } = behavior();
    if (onList === 'indent') return (shift ? indentLess : indentMore)({ state, dispatch });
    const lines = new Set<number>();
    for (const range of state.selection.ranges) {
      const end = state.doc.lineAt(range.to).number;
      for (let n = state.doc.lineAt(range.from).number; n <= end; n++) {
        if (range.to > range.from && n === end && state.doc.line(n).from === range.to) continue;
        lines.add(n);
      }
    }
    const changes: { from: number; to?: number; insert: string }[] = [];
    for (const n of [...lines].sort((a, b) => a - b)) {
      const line = state.doc.line(n);
      const plain = codeAt(state, line.from + Math.min(1, line.length));
      const match = tabLine.exec(line.text)!;
      const indentWidth = match[1]!, quote = match[2]!;
      const inner = /^([ \t]*)/.exec(match[3]!)![0];
      const body = match[3]!.slice(inner.length);
      const quoted = !plain && quote.length > 0;
      const list = !plain && tabListMarker.test(body);
      const prefix = line.from + indentWidth.length + quote.length;
      if (!shift) {
        if (list) changes.push({ from: prefix, insert: unit });
        else if (quoted) changes.push({ from: prefix, insert: '> ' });
        else changes.push({ from: line.from, insert: unit });
      } else if (list && inner.length) {
        const target = previousIndentWidth(inner, unit);
        changes.push({ from: prefix + target, to: prefix + inner.length, insert: '' });
      } else if (quoted && !list) {
        const trimmed = quote.replace(/>[ \t]?$/, '');
        changes.push({ from: line.from + indentWidth.length + trimmed.length, to: prefix, insert: '' });
      } else if (indentWidth.length) {
        const target = previousIndentWidth(indentWidth, unit);
        changes.push({ from: line.from + target, to: line.from + indentWidth.length, insert: '' });
      }
    }
    if (!changes.length) return true;
    if (dispatch) {
      const set = state.changes(changes);
      dispatch(state.update(annotate({ changes: set, selection: state.selection.map(set, 1) })));
    }
    return true;
  };
}
