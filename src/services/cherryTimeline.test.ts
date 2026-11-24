// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { EditorState } from '@codemirror/state';
import { formatMarkdown, markdownFormatActionSchema } from '../editor/markdownFormatting';
import { analyzeMarkdown } from './markdownPipeline';
import { convertMarkdownExport, markdownPrintHtml } from './markdownFormatExport';
import { renderMarkdownClipboardHtml } from './markdownHtml';
import type { Element } from 'hast';

const source = [
  '::: timeline **交付计划**', ':: [✓] 2026-10-04 **立项**', '  已审阅 [方案][ref]。', '',
  '```text', ':: [done] 不当成节点', ':::', '```', ':: [~] v1.2 测试',
  ':: 上线', ':: [!] 2026-11-23 回滚', ':: [★] 2026-12-01 验收', ':::', '', '正文继续。', '', '[ref]: https://example.com',
].join('\r\n');
const classify = (node: Element, name: string) => Array.isArray(node.properties.className) && node.properties.className.includes(name);

it('retains source positions, inline Markdown, aliases, code fences and document-wide link definitions', () => {
  const input = '\ufeff' + source;
  const { ast, tree, exportTargets } = analyzeMarkdown(input);
  const group = ast.children[0];
  expect(group).toMatchObject({ type: 'containerDirective', name: 'cherry-timeline', position: { start: { offset: 1 }, end: { offset: input.indexOf('\r\n\r\n正文继续') } } });
  const preview = tree.children.find(node => node.type === 'element' && classify(node, 'cherry-timeline')) as Element;
  expect(preview?.children[0]).toMatchObject({ tagName: 'div', children: [{ tagName: 'strong' }] });
  const items = (preview.children[1] as Element).children as Element[];
  expect(items.map(item => (item.properties.className as string[])[1])).toEqual(['done', 'doing', 'todo', 'error', 'milestone'].map(status => 'cherry-timeline--item__' + status));
  expect(renderMarkdownClipboardHtml(tree)).toContain('href="https://example.com/"');
  expect(exportTargets?.targets.map(target => input.slice(target.start, target.end))).toEqual(['https://example.com']);
});

it.each([
  '```text\n::: timeline Example\n:: First\n:::\n```',
  '::: timeline\n:: No closing marker',
  '::: timeline\nBefore any item must not be dropped\n:: Item\n:::',
  '::: timeline\n:: First\n::: timeline Nested\n:: Another\n:::\n:::',
])('does not activate invalid or literal timelines: %j', input => {
  expect(analyzeMarkdown(input).ast.children.some(node => node.type === 'containerDirective' && node.name === 'cherry-timeline')).toBe(false);
});

it('preserves status, dates and content in source order in Word, HTML print and RST', async () => {
  const { tree } = analyzeMarkdown(source);
  const word = await convertMarkdownExport(source, 'Timeline', 'docx');
  const xml = strFromU8(unzipSync(word.data)['word/document.xml']!);
  const rst = new TextDecoder().decode((await convertMarkdownExport(source, 'Timeline', 'rst')).data);
  const print = await markdownPrintHtml(tree, 'Timeline', false, new Map());
  for (const rendered of [xml, rst, print, renderMarkdownClipboardHtml(tree)]) {
    expect(rendered).toMatch(/交付计划[\s\S]*已完成[\s\S]*2026-10-04[\s\S]*立项[\s\S]*验收[\s\S]*正文继续/u);
    expect(rendered).not.toContain('::: timeline');
  }
});

it('inserts a template after the selected paragraph, not inside existing blocks, and leaves v1 frozen', () => {
  const command = formatMarkdown({ kind: 'bodyTimeline' });
  let state = EditorState.create({ doc: 'Keep **everything**\nsecond line.\n\n# Next', selection: { anchor: 1, head: 7 } });
  expect(command({ state, dispatch: tr => { state = tr.state; } })).toBe(true);
  expect(state.doc.toString()).toMatch(/^Keep \*\*everything\*\*\nsecond line\.\n\n::: timeline 时间线[\s\S]+\n:::\n\n# Next$/u);
  expect(state.sliceDoc(state.selection.main.from, state.selection.main.to)).toBe('时间线');
  const blocked = EditorState.create({ doc: '```text\ninside\n```', selection: { anchor: 10 } });
  expect(command({ state: blocked, dispatch: () => { throw new Error('must not write'); } })).toBe(false);
  expect(markdownFormatActionSchema.safeParse({ kind: 'bodyTimeline' }).success).toBe(false);
});
