import { TableLayoutOverlap, type LayoutTransform } from './remapMarkdownTableLayout';
import type { SourcePatch } from '../application/markdownPatch';
import { validateSourcePatches } from '../application/markdownPatch';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { formatTableLayout, listLayoutTables, validateTableLayout } from '../services/markdownTableLayout';

export function findTableLayout(source: string, tableFrom: number) {
  if (!source.includes('<!-- mosaicmind:table-layout ')) return;
  return listLayoutTables(analyzeMarkdown(source, 'references').ast, source)
    .find(({ table }) => table.position!.start.offset === tableFrom);
}

/** Layout and data updates land in the same source transaction. Never reuse a
 * stale layout after rewriting a row or column with a different meaning. */
export function refreshTableLayout(source: string, tableFrom: number, patches: SourcePatch[], transform: LayoutTransform, splitOverlaps = false) {
  if (!patches.length) return patches;
  const layout = findTableLayout(source, tableFrom);
  if (!layout?.marker) return patches;
  if (!layout.ranges) throw new Error('合并布局已失配，请先检查或移除源码中的布局标记。');
  const ranges = splitOverlaps ? layout.ranges.flatMap(range => {
    try { return transform([range]); } catch (reason) {
      if (!(reason instanceof TableLayoutOverlap)) throw reason;
      return [];
    }
  }) : transform(layout.ranges);
  if (!ranges.length) {
    const from = layout.table.position!.end.offset!, to = layout.marker.position!.end.offset!;
    const updated = [...patches, { from, to, expected: source.slice(from, to), insert: '' }];
    validateSourcePatches(source, updated);
    return updated;
  }
  const next = patches.reduceRight((text, patch) => text.slice(0, patch.from) + patch.insert + text.slice(patch.to), source);
  const table = findTableLayout(next, tableFrom)?.table;
  if (!table) throw new Error('修改后无法保留原表格的合并布局。');
  validateTableLayout(next, table, ranges);
  const from = layout.marker.position!.start.offset!, to = layout.marker.position!.end.offset!;
  const updated = [...patches, { from, to, expected: source.slice(from, to), insert: formatTableLayout(next, table, ranges) }];
  validateSourcePatches(source, updated);
  return updated;
}
