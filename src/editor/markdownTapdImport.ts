import { analyzeMarkdown } from '../services/markdownPipeline';
import { formatTableLayout, validateTableLayout, type TableMergeRange } from '../services/markdownTableLayout';
import { validateSourcePatches } from '../application/markdownPatch';

/** Bounded TAPD import subset from the Cherry 0.11.13 fixture: horizontal runs
 * first, then join same-width runs vertically. Unsupported spans are not guessed. */
export function planTapdTableImport(source: string, from: number) {
  const root = analyzeMarkdown(source, 'references').ast;
  const target = root.children.find(node => node.type === 'paragraph' && node.position?.start.offset === from);
  if (!target || source.length > 262144) throw new Error('找不到受支持的顶层 TAPD 表格块。');
  const to = target.position!.end.offset!, expected = source.slice(from, to);
  const raw = expected.split(/\r?\n/u), auto = raw[0]!.startsWith('|||');
  if (raw.length > 100 || !raw.every((line, index) => (index === 0 && auto ? /^\|\|\|[^|].*\|\|[ \t]*$/u : /^\|\|[^|].*\|\|[ \t]*$/u).test(line)))
    throw new Error('仅支持每行由双竖线分隔、完整收尾的 TAPD 表格；原文未改变。');
  const rows = raw.map((line, index) => line.trimEnd().slice(index === 0 && auto ? 3 : 2, -2).split('||').map(value => value.trim()));
  const columns = rows[0]!.length;
  if (!columns || columns > 32 || rows.length * columns > 2000 || !rows.every(row => row.length === columns &&
    row.every(value => value.length <= 8192 && !/[|\\\0]/u.test(value) && !/<(?!br>)/u.test(value))))
    throw new Error('TAPD 的不规则行、嵌入分隔符、转义或原始 HTML 无法可靠转换；原文未改变。');
  const header = rows[0]!.some(value => value.startsWith('~T') || value.endsWith('~T'));
  const alignment = Array<string>(columns).fill('---');
  if (header) rows[0] = rows[0]!.map((value, column) => {
    const left = value.startsWith('~T'), right = value.endsWith('~T');
    alignment[column] = `${left ? ':' : ''}---${right ? ':' : ''}`;
    return value.replace(/^~T|~T$/gu, '').trim();
  });
  else rows.unshift(Array<string>(columns).fill(''));
  const ranges: TableMergeRange[] = [];
  if (auto) {
    const perRow: (TableMergeRange & { value: string })[][] = [];
    for (let row = 1; row < rows.length; row++) {
      const spans: typeof perRow[number] = [];
      for (let col = 0; col < columns;) {
        const value = rows[row]![col]!;
        let right = col;
        while (value && right + 1 < columns && rows[row]![right + 1] === value) right++;
        const continuation = value && perRow[row - 1]?.find(span => span.left === col && span.right === right && span.value === value);
        const span = continuation || { top: row, bottom: row, left: col, right, value };
        span.bottom = row;
        spans.push(span);
        col = right + 1;
      }
      perRow[row] = spans;
    }
    for (const spans of perRow) for (const { top, bottom, left, right } of spans ?? []) {
      const span = { top, bottom, left, right };
      if ((span.top < span.bottom || span.left < span.right) && !ranges.some(existing => existing.top === span.top && existing.left === span.left)) ranges.push(span);
    }
    // Cherry's internal span map is not a safe rectangle for partially overlapping runs.
    for (let r = 1; r < rows.length - 1; r++) for (let c = 0; c < columns; c++) {
      if (rows[r]![c] && rows[r]![c] === rows[r + 1]![c] && !ranges.some(span => span.top <= r && span.bottom > r && span.left <= c && span.right >= c))
        throw new Error('TAPD 包含不规则交叉合并；请在源码中调整后再导入。');
    }
  }
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const grid = [rows[0]!, alignment, ...rows.slice(1)].map(row => `| ${row.join(' | ')} |`).join(eol);
  const table = analyzeMarkdown(grid, 'references').ast.children[0];
  if (table?.type !== 'table' || table.position?.end.offset !== grid.length) throw new Error('转换结果不是有效的 GFM 表格。');
  validateTableLayout(grid, table, ranges);
  const insert = ranges.length ? grid + eol + formatTableLayout(grid, table, ranges) : grid;
  const patches = [{ from, to, expected, insert }];
  if (source.length - expected.length + insert.length > 262144) throw new Error('转换后超出文档容量。');
  validateSourcePatches(source, patches);
  return { patches, expected, grid, ranges };
}
