import type { Nodes } from 'mdast';
import { z } from 'zod';
import { taskMarkerPatch } from '../domain/markdownTaskMarker';
import { analyzeMarkdown } from '../services/markdownPipeline';
import type { SourcePatch } from './markdownPatch';

export const markdownTaskSelection = z.strictObject({ itemFrom: z.number().int().nonnegative(), checked: z.boolean() });
export const markdownTaskPlan = markdownTaskSelection.extend({ source: z.string().max(262144) });
export type MarkdownTaskSelection = z.infer<typeof markdownTaskSelection>;

export function queryMarkdownTasks(source: string) {
  if (source.length > 262144) throw new Error('任务状态工具支持不超过 262144 个 UTF-16 单元的 Markdown；较大文档请使用源码。');
  const items: { itemFrom: number; markerFrom: number; marker: string; checked: boolean }[] = [];
  function visit(node: Nodes) {
    if (node.type === 'containerDirective' && !node.data?.hName) return;
    if (node.type === 'listItem' && typeof node.checked === 'boolean' && node.position?.start.offset !== undefined) {
      const itemFrom = node.position.start.offset;
      const end = source.indexOf('\n', itemFrom);
      const head = /^(?:[-+*]|\d{1,9}[.)])[ \t]+(\[[ xX]\])(?=[ \t\r]|$)/u.exec(source.slice(itemFrom, end < 0 ? source.length : end));
      if (head && (head[1]![1] !== ' ') === node.checked)
        items.push({ itemFrom, markerFrom: itemFrom + head[0].length - 3, marker: head[1]!, checked: node.checked });
    }
    if ('children' in node) node.children.forEach(visit);
  }
  visit(analyzeMarkdown(source, 'references').ast);
  return items;
}

export function planMarkdownTask({ source, itemFrom, checked }: z.infer<typeof markdownTaskPlan>): [SourcePatch] {
  const item = queryMarkdownTasks(source).find(task => task.itemFrom === itemFrom);
  const patch = item && taskMarkerPatch(item.markerFrom, item.marker, checked);
  if (!patch) throw new Error('任务不存在、标记无法精确定位或已是目标状态；请重新读取活动草稿。');
  return [patch];
}
