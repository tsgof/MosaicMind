import type { ChangeSet, Text } from '@codemirror/state';

// CodeMirror uses LF positions. Splice the authoritative source so untouched CRLF and mixed
// line endings survive editing, undo and redo. Only newly inserted breaks use the document EOL.
export function applySourceChanges(source: string, before: Text, changes: ChangeSet, eol: 'lf' | 'crlf'): string {
  const offsets: number[] = [0];
  for (let index = 0; index < source.length; index++) {
    if (source[index] === '\r' && source[index + 1] === '\n') index++;
    offsets.push(index + 1);
  }
  if (offsets.length - 1 !== before.length) throw new Error('Markdown 源码与编辑会话不同步，已停止保存。');
  let end = 0;
  let next = '';
  changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    next += source.slice(end, offsets[from]) + inserted.toString().replace(/\n/g, eol === 'crlf' ? '\r\n' : '\n');
    end = offsets[to]!;
  });
  return next + source.slice(end);
}
