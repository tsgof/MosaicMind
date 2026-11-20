import { z } from 'zod';
import type { Table, TableRow } from 'mdast';
import type { MarkdownTable } from './markdownTables';

const row = z.number().int().min(1).max(99);
const column = z.number().int().min(0).max(31);
export const tableMoveActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('move_row'), from: row, to: row }),
  z.strictObject({ kind: z.literal('move_column'), from: column, to: column }),
]);
export type TableMoveAction = z.infer<typeof tableMoveActionSchema>;
const unsupported = () => { throw new Error('无法保真移动此表格：请检查行列范围或先在源码中整理不规则行。'); };

function move<T>(items: readonly T[], from: number, to: number) {
  const result = [...items];
  result.splice(to, 0, result.splice(from, 1)[0]!);
  return result;
}

/** The only separators for data/header rows come from the parsed GFM cells,
 * never from splitting the row on pipe characters. Preserve position padding,
 * optional outside pipes and whitespace after the trailing pipe. */
function columnLine(text: string, row: TableRow, lineOffset: number, from: number, to: number) {
  const starts = row.children.map(cell => cell.position!.start.offset! - lineOffset);
  const first = starts[0]!;
  const left = first + Number(text[first] === '|');
  let end = text.length;
  while (end > left && /[ \t]/u.test(text[end - 1]!)) end--;
  const tail = /(?<!\\)(?:\\\\)*\|$/u.test(text.slice(left, end)) ? end - 1 : end;
  const cells = starts.map((start, index) => {
    if (index > 0 && text[start] !== '|') return unsupported();
    const a = index === 0 ? left : start + 1;
    const b = starts[index + 1] ?? tail;
    if (a > b) return unsupported();
    return text.slice(a, b);
  });
  return text.slice(0, left) + move(cells, from, to).join('|') + text.slice(tail);
}

/** The alignment line has no mdast cells; its grammar has only unescaped
 * pipes, colons, dashes and whitespace. Verify full coverage before moving. */
function alignmentLine(text: string, columns: number, from: number, to: number) {
  const parts = /^([ \t]*\|?)([ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*)(\|?[ \t]*)$/u.exec(text);
  if (!parts) return unsupported();
  const cells = parts[2]!.split('|');
  if (cells.length !== columns) return unsupported();
  return parts[1] + move(cells, from, to).join('|') + parts[3];
}

export function moveMarkdownTableSource(table: MarkdownTable, node: Table, eol: string, input: TableMoveAction) {
  const { kind, from, to } = tableMoveActionSchema.parse(input);
  const size = kind === 'move_row' ? table.rows.length : table.align.length;
  if (from >= size || to >= size) return unsupported();
  if (from === to) return null;
  const lines = table.expected.split(eol);
  if (lines.length !== table.rows.length + 1) return unsupported();
  if (kind === 'move_row') {
    return { source: [...lines.slice(0, 2), ...move(lines.slice(2), from - 1, to - 1)].join(eol),
      rows: move(table.rows, from, to), align: table.align };
  }
  if (table.rows.some(cells => cells.length !== size)) return unsupported();
  const offsets = [table.from];
  for (const line of lines.slice(0, -1)) offsets.push(offsets.at(-1)! + line.length + eol.length);
  const reordered = lines.map((line, index) => index === 1 ? alignmentLine(line, size, from, to) :
    columnLine(line, node.children[index > 1 ? index - 1 : index]!, offsets[index]!, from, to));
  return { source: reordered.join(eol), rows: table.rows.map(cells => move(cells, from, to)), align: move(table.align, from, to) };
}
