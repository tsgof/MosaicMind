import { diffArrays, type ArrayChange } from 'diff';

export const historyLineLimits = { characters: 262_144, linesPerSide: 6_000, edits: 192, rows: 480 } as const;
export type HistoryLine = { kind: 'equal' | 'add' | 'remove'; raw: string };
export type HistoryDiffRow = HistoryLine | { kind: 'omitted'; count: number };
export type HistoryLineComparison =
  | { kind: 'equal' }
  | { kind: 'fallback'; reason: 'size' | 'lines' | 'edits' | 'rows' }
  | { kind: 'lines'; added: number; removed: number; rows: HistoryDiffRow[] };

/** Contrast exact physical lines, including their original terminators. The comparison
 * is only a display projection: no normalization, editing, restore or persistence. */
export function compareHistoryLines(before: string, after: string): HistoryLineComparison {
  if (before === after) return { kind: 'equal' };
  if (before.length + after.length > historyLineLimits.characters) return { kind: 'fallback', reason: 'size' };
  const oldLines = splitLines(before), newLines = splitLines(after);
  if (!oldLines || !newLines) return { kind: 'fallback', reason: 'lines' };
  const changes = diffArrays(oldLines, newLines, { maxEditLength: historyLineLimits.edits, timeout: 50 });
  if (!changes) return { kind: 'fallback', reason: 'edits' };

  let added = 0, removed = 0, total = 0;
  for (const change of changes) {
    const count = change.value.length;
    total += count;
    if (change.added) added += count;
    if (change.removed) removed += count;
  }
  if (total <= historyLineLimits.rows) return { kind: 'lines', added, removed, rows: projectRows(changes, Infinity) };
  for (const context of [3, 1, 0]) {
    const rows = projectRows(changes, context);
    if (rows.length <= historyLineLimits.rows) return { kind: 'lines', added, removed, rows };
  }
  return { kind: 'fallback', reason: 'rows' };
}

function splitLines(source: string): string[] | null {
  const lines: string[] = [];
  let start = 0;
  for (let index = 0; index < source.length; index++) {
    if (source[index] !== '\r' && source[index] !== '\n') continue;
    if (source[index] === '\r' && source[index + 1] === '\n') index++;
    lines.push(source.slice(start, index + 1));
    if (lines.length > historyLineLimits.linesPerSide) return null;
    start = index + 1;
  }
  if (start < source.length) lines.push(source.slice(start));
  return lines.length <= historyLineLimits.linesPerSide ? lines : null;
}

function projectRows(changes: ArrayChange<string>[], context: number): HistoryDiffRow[] {
  const rows: HistoryDiffRow[] = [];
  for (let i = 0; i < changes.length; i++) {
    const { added, removed, value } = changes[i]!;
    const kind: HistoryLine['kind'] = added ? 'add' : removed ? 'remove' : 'equal';
    const head = i === 0 ? 0 : context;
    const tail = i === changes.length - 1 ? 0 : context;
    if (kind === 'equal' && value.length > head + tail + 1) {
      for (let j = 0; j < head; j++) rows.push({ kind, raw: value[j]! });
      rows.push({ kind: 'omitted', count: value.length - head - tail });
      for (let j = value.length - tail; j < value.length; j++) rows.push({ kind, raw: value[j]! });
    } else for (const raw of value) rows.push({ kind, raw });
  }
  return rows;
}
