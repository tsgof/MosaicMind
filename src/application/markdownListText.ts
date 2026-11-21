import type { ListItem, Root } from 'mdast';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { validateSourcePatches, type SourcePatch } from './markdownPatch';

export interface ListTextPlan {
  source: string;
  itemFrom: number;
  expected: string;
  text: string;
}

export const listTextSourceLimit = 262144;
const itemPrefix = /^(?:[-+*]|\d{1,9}[.)])[ \t]+(\[[ xX]\][ \t]+)?$/u;
const controlsOrLineBreaks = /(?!\t)[\p{Cc}\p{Zl}\p{Zp}]/u;

function plainTextRange(source: string, item: ListItem) {
  if (item.children.length !== 1 || item.children[0]?.type !== 'paragraph') return;
  const [paragraph] = item.children;
  if (paragraph.children.length !== 1 || paragraph.children[0]?.type !== 'text') return;
  const [text] = paragraph.children;
  const itemFrom = item.position?.start.offset;
  const start = text.position?.start.offset;
  const to = text.position?.end.offset;
  if (itemFrom === undefined || start === undefined || to === undefined) return;
  const raw = source.slice(start, to);
  // GFM can leave extra whitespace after its task marker in the text node.
  // Keep that padding in the prefix and never include trailing line padding.
  const from = start + (/^[ \t]*/u.exec(raw)?.[0].length ?? 0);
  const match = itemPrefix.exec(source.slice(itemFrom, from));
  const expected = source.slice(from, to);
  if (
    !match ||
    Boolean(match[1]) !== (typeof item.checked === 'boolean') ||
    !expected ||
    controlsOrLineBreaks.test(expected) ||
    expected !== text.value.replace(/^[ \t]*/u, '')
  )
    return;
  return { itemFrom, textOffset: start, from, to, expected, checked: item.checked ?? null };
}

export type MarkdownListTextTarget = NonNullable<ReturnType<typeof plainTextRange>>;

export function markdownListTextTargets(source: string, ast?: Root) {
  const targets: MarkdownListTextTarget[] = [];
  if (source.length > listTextSourceLimit) return targets;
  for (const node of (ast ?? analyzeMarkdown(source, 'references').ast).children) {
    if (node.type !== 'list') continue;
    for (const item of node.children) {
      const target = plainTextRange(source, item);
      if (target) targets.push(target);
    }
  }
  return targets;
}

function findTopLevelListText(source: string, itemFrom: number) {
  for (const node of analyzeMarkdown(source, 'references').ast.children) {
    if (node.type !== 'list') continue;
    const item = node.children.find((item) => item.position?.start.offset === itemFrom);
    if (item) return plainTextRange(source, item);
  }
}

/** Plan only: callers must bind this source to the active session/revision and
 * send the patch through the existing coordinator, never directly to storage. */
export function planMarkdownListText({ source, itemFrom, expected, text }: ListTextPlan): [] | [SourcePatch] {
  if (source.length > listTextSourceLimit || !Number.isSafeInteger(itemFrom) || itemFrom < 0) {
    throw new Error('列表项位置无效或文档超出解析预算，请使用源码。');
  }
  const target = findTopLevelListText(source, itemFrom);
  if (!target || target.expected !== expected) {
    throw new Error('列表项不是可编辑的单行纯文字，或原文已变化，请重新读取活动草稿。');
  }
  if (text === expected) return [];
  if (
    !text ||
    text.trim() !== text ||
    controlsOrLineBreaks.test(text) ||
    source.length - expected.length + text.length > listTextSourceLimit
  ) {
    throw new Error('请输入不带首尾空白的单行文字。');
  }
  const { from, to } = target;
  const patch = { from, to, expected, insert: text };
  validateSourcePatches(source, [patch]);
  // Even a single line could create a task marker, nested block, link or
  // delimiter. Use the same production parser to reject structural changes.
  const edited = source.slice(0, from) + text + source.slice(to);
  const after = findTopLevelListText(edited, itemFrom);
  if (
    !after ||
    after.from !== from ||
    after.to !== from + text.length ||
    after.expected !== text ||
    after.checked !== target.checked
  ) {
    throw new Error('修改会引入 Markdown 结构或改变任务状态，请使用源码。');
  }
  return [patch];
}
