import { validateSourcePatches, type SourcePatch } from '../application/markdownPatch';
import { visualTableSourceLimit } from '../domain/markdownNestedTables';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { containsCell, formatTableLayout, listLayoutTables, recoverableTableRanges, tableMergeRangeSchema, validateTableLayout, type LayoutCell, type TableMergeRange } from '../services/markdownTableLayout';

export type TableLayoutEdit = { kind: 'merge'; range: TableMergeRange } | { kind: 'split'; row: number; column: number } | { kind: 'discard_invalid' } | { kind: 'rebind' };
export type TableRebindRange = { range: TableMergeRange; anchor: string };
export type TableLayoutPlan = { patches: SourcePatch[]; hidden: LayoutCell[]; rebind?: TableRebindRange[] };

export function unavailableTableStructure(): never { throw new Error('此表格不支持当前行列操作。'); }

export function planTableLayout(source: string, tableFrom: number, action: TableLayoutEdit): TableLayoutPlan {
  if (source.length > visualTableSourceLimit) throw new Error('文档超过可视表格容量，请使用源码编辑。');
  const find = (text: string) => listLayoutTables(analyzeMarkdown(text, 'references').ast, text)
    .find(({ table }) => table.position!.start.offset === tableFrom);
  const target = find(source);
  if (!target) throw new Error('表格或合并标记已改变，请检查源码。');
  if (action.kind === 'discard_invalid') {
    if (!target.marker || target.ranges) throw new Error('没有需要移除的失配布局。');
    const from = target.table.position!.end.offset!, to = target.marker.position!.end.offset!;
    const patches = [{ from, to, expected: source.slice(from, to), insert: '' }];
    validateSourcePatches(source, patches);
    return { patches, hidden: [] };
  }
  if (action.kind === 'rebind') {
    const { table, marker, ranges } = target;
    if (!marker || ranges) throw new Error('没有需要重新绑定的失配布局。');
    const { rows, ranges: recovered } = recoverableTableRanges(source, table, marker);
    const { start, end } = marker.position!;
    const patches = [{ from: start.offset!, to: end.offset!, expected: marker.value, insert: formatTableLayout(source, table, recovered) }];
    validateSourcePatches(source, patches);
    const result = source.slice(0, start.offset!) + patches[0]!.insert + source.slice(end.offset!);
    if (result.length > visualTableSourceLimit || !find(result)?.ranges) throw new Error('无法将旧范围绑定到当前表格。');
    return { patches, hidden: hiddenCells(rows, recovered), rebind: recovered.map(range => ({ range, anchor: rows[range.top]?.[range.left] ?? '' })) };
  }
  if (target.marker && !target.ranges) throw new Error('表格或合并标记已改变，请检查源码。');
  const { table, marker } = target, ranges = target.ranges ?? [];
  const next = action.kind === 'merge' ? [...ranges.filter(range => !(
    containsCell(action.range, range.top, range.left) && containsCell(action.range, range.bottom, range.right)
  )), tableMergeRangeSchema.parse(action.range)] : ranges.filter(range => !containsCell(range, action.row, action.column));
  if (action.kind === 'merge' && ranges.some(range => range.top === action.range.top && range.bottom === action.range.bottom &&
      range.left === action.range.left && range.right === action.range.right)) throw new Error('该区域已合并。');
  const rows = validateTableLayout(source, table, next);
  const hidden = action.kind === 'merge' ? hiddenCells(rows, [action.range]) : [];
  if (action.kind === 'split' && next.length === ranges.length) return { patches: [], hidden };
  const end = table.position!.end.offset!;
  const from = marker && next.length ? marker.position!.start.offset! : end;
  const to = marker?.position?.end.offset ?? end;
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const prefix = source.slice(source.lastIndexOf('\n', end - 1) + 1, table.children.at(-1)!.position!.start.offset!);
  const insert = next.length ? (marker ? '' : eol + prefix) + formatTableLayout(source, table, next) : '';
  const patches: SourcePatch[] = [{ from, to, expected: source.slice(from, to), insert }];
  validateSourcePatches(source, patches);
  const result = source.slice(0, from) + insert + source.slice(to);
  const verified = find(result);
  if (result.length > visualTableSourceLimit || !verified || verified.table.position!.end.offset !== end ||
      (next.length ? JSON.stringify(verified.ranges) !== JSON.stringify(next) : Boolean(verified.marker)))
    throw new Error('无法在同一 Markdown 容器中保存合并布局。');
  // Callers must ask for explicit confirmation before submitting a plan with hidden values.
  return { patches, hidden };
}

function hiddenCells(rows: string[][], ranges: readonly TableMergeRange[]) {
  const hidden: LayoutCell[] = [];
  for (const { top, bottom, left, right } of ranges) {
    for (let row = top; row <= bottom; row++) for (let column = left; column <= right; column++) {
      const value = rows[row]?.[column];
      if (value && (row !== top || column !== left)) hidden.push({ row, column, value });
    }
  }
  return hidden;
}
