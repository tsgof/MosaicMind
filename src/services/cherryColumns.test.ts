// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { analyzeMarkdown } from './markdownPipeline';
import { convertMarkdownExport, markdownPrintHtml } from './markdownFormatExport';
import { renderMarkdownClipboardHtml } from './markdownHtml';
import { cherryColumnClasses as cols, isCherryColumnContainer } from './cherryPanels';
import { EditorState } from '@codemirror/state';
import { formatMarkdown, markdownFormatActionSchema } from '../editor/markdownFormatting';

const source = ['::: cols center', '## 第一列', '', '第一段 [引用][ref]。', '', '```text', '::', ':::', '```', '::', '## 第二列', '', '| Name | Value |', '| --- | --- |', '| A | Two |', '::', '第三列正文', ':::', '', '块外正文。', '', '[ref]: https://example.com'].join('\r\n');
const groups = (value: string) => analyzeMarkdown(value, 'references').ast.children.filter(isCherryColumnContainer);

it('keeps headings, code markers, table and document-wide reference offsets across columns', () => {
  const raw = '\ufeff' + source;
  const analysis = analyzeMarkdown(raw);
  const group = analysis.ast.children.filter(isCherryColumnContainer)[0]!;
  expect(group.name).toBe(cols.group);
  expect(group.children).toHaveLength(3);
  expect(group.data?.hProperties).toEqual({ className: [cols.group, 'cherry-panel-cols__3cols'], dataCherryAlign: 'center' });
  expect(raw.slice(group.position?.start.offset, group.position?.end.offset)).toBe(source.split('\r\n\r\n块外')[0]);
  expect(analysis.derived?.outline.map(entry => [entry.text, entry.start])).toEqual([['第一列', raw.indexOf('## 第一列')], ['第二列', raw.indexOf('## 第二列')]]);
  const html = new DOMParser().parseFromString(renderMarkdownClipboardHtml(analysis.tree), 'text/html');
  expect(html.querySelector('a')?.getAttribute('href')).toBe('https://example.com/');
  expect(html.querySelector('pre')?.textContent).toContain('::\n:::');
  expect(html.querySelector('td')?.textContent).toBe('A');
});

it.each([
  '```md\n::: cols\nOne\n::\nTwo\n:::\n```', '::: cols\nOne\n::\nTwo',
  '::: cols{style="color:red"}\nOne\n::\nTwo\n:::', '::: cols\nOne\n::: cols\nNested\n:::\n::\nTwo\n:::',
])('keeps unsupported or fenced syntax out of the column layout: %s', input => {
  expect(groups(input)).toEqual([]);
  expect(renderMarkdownClipboardHtml(analyzeMarkdown(input).tree)).toContain('One');
});

it('accepts legacy fixed counts without truncating and leaves unrelated panels independent', () => {
  const input = ':::tabs\n:: A\nA body\n:::\n\n::: 3cols r\nOne\n::\nTwo\n:::\n\n:::cols\nA\n::\nB\n:::';
  expect(groups(input).map(g => g.children.length)).toEqual([3, 2]);
  expect(groups(input)[0]?.data?.hProperties?.dataCherryAlign).toBe('right');
  const tree = analyzeMarkdown(input).ast;
  expect(tree.children[0]).toMatchObject({ name: 'cherry-tabs' });
});

it('trims empty trailing modern columns and keeps excess fixed-column text in the last column', () => {
  expect(groups('::: cols\nOne\n::\nTwo\n::\n\n:::')[0]?.children).toHaveLength(2);
  const source = ':::2cols\nOne\n::\nTwo\n::\nNot dropped\n:::';
  expect(groups(source)[0]?.children).toHaveLength(2);
  expect(renderMarkdownClipboardHtml(analyzeMarkdown(source).tree)).toContain('Not dropped');
});

it('exports every column in source order in HTML, Word, clipboard, print and RST', async () => {
  const value = source.replace('::: cols center', '::: cols');
  const tree = analyzeMarkdown(value).tree;
  const docx = await convertMarkdownExport(value, 'Columns', 'docx');
  const xml = strFromU8(unzipSync(docx.data)['word/document.xml']!);
  const html = await convertMarkdownExport(value, 'Columns', 'html');
  const rst = await convertMarkdownExport(value, 'Columns', 'rst');
  const print = await markdownPrintHtml(tree, 'Columns', false, new Map());
  for (const text of [xml, renderMarkdownClipboardHtml(tree), new TextDecoder().decode(html.data), new TextDecoder().decode(rst.data), print])
    expect(text).toMatch(/第一列[\s\S]*第二列[\s\S]*第三列正文[\s\S]*块外正文/u);
  expect(xml).not.toContain('::: cols');
});

it('uses the same insertion boundary as tabs and leaves frozen v1 unchanged', () => {
  const command = formatMarkdown({ kind: 'bodyColumns' });
  const original = '已有正文\n这是续行。';
  let state = EditorState.create({ doc: original, selection: { anchor: 1 } });
  expect(command({ state, dispatch: transaction => { state = transaction.state; } })).toBe(true);
  expect(state.doc.toString()).toBe(`${original}\n\n::: cols\n第一列\n::\n第二列\n:::`);
  expect(state.sliceDoc(state.selection.main.from, state.selection.main.to)).toBe('第一列');
  const position = state.doc.toString().indexOf('第一列') + 1;
  state = state.update({ selection: { anchor: position } }).state;
  expect(command({ state, dispatch: () => { throw new Error('unexpected nested insertion'); } })).toBe(false);
  expect(markdownFormatActionSchema.safeParse({ kind: 'bodyColumns' }).success).toBe(false);
});
