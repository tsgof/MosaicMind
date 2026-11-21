import type { ChangeSet, Text } from '@codemirror/state';

export function sourceOffsetMapper(source: string, before: Text, breakExtras?: readonly number[]) {
  // Only CRLF contributes an extra source code unit. LF/lone CR need no map;
  // allocating one number for every character made each key an O(source) allocation.
  const extra: number[] = [];
  if (!breakExtras && source.includes('\r')) for (const match of source.matchAll(/\r\n/g)) extra.push(match.index - extra.length);
  if (source.length - (breakExtras?.at(-1) ?? extra.length) !== before.length) throw new Error('Markdown 源码与编辑会话不同步，已停止保存。');
  return (position: number) => {
    if (breakExtras) return position + (breakExtras.at(-1) === 0 ? 0 : breakExtras[before.slice(0, position).lines - 1] ?? 0);
    let low = 0, high = extra.length;
    while (low < high) { const middle = (low + high) >>> 1; if (extra[middle]! < position) low = middle + 1; else high = middle; }
    return position + low;
  };
}

// CodeMirror uses LF positions. Splice the authoritative source so untouched CRLF and mixed
// line endings survive editing, undo and redo. Only newly inserted breaks use the document EOL.
export function applySourceChanges(source: string, before: Text, changes: ChangeSet, eol: 'lf' | 'crlf', breakExtras?: readonly number[]): string {
  const offset = sourceOffsetMapper(source, before, breakExtras);
  let end = 0;
  let next = '';
  changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    next += source.slice(end, offset(from)) + inserted.toString().replace(/\n/g, eol === 'crlf' ? '\r\n' : '\n');
    end = offset(to);
  });
  return next + source.slice(end);
}
