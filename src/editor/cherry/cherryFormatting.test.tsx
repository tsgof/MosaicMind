// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { history, undo, undoDepth } from '@codemirror/commands';
import { analyzeMarkdown } from '../../services/markdownPipeline';
import { MarkdownPreviewContent } from '../MarkdownPreview';
import { convertMarkdownExport } from '../../services/markdownFormatExport';
import { sourceHistory } from '../sourceHistory';
import { markdownContent } from '../../domain/noteContent';
import { diagramSources, formatMarkdown, planMarkdownFormat, type MarkdownFormatAction } from '../markdownFormatting';
import { cherryMarkdownSyntax } from './cherryMarkdownSyntax';
import { liveMarkdown, refreshLiveMarkdown } from '../markdownLive';

afterEach(cleanup);
it('renders Cherry color, size, nested emphasis, superscript, subscript, highlight and underline safely', () => {
  const source = '!!red **红色**!! !24 大字! x^2^ H^^2^^O ==高亮== /下划线/';
  const { container } = render(<MarkdownPreviewContent analysis={analyzeMarkdown(source)} />);
  expect(container.querySelector('span[style*="color"] strong')).toHaveTextContent('红色');
  expect(container.querySelector('span[style*="24px"]')).toHaveTextContent('大字');
  expect(container.querySelector('sup')).toHaveTextContent('2');
  expect(container.querySelector('sub')).toHaveTextContent('2');
  expect(container.querySelector('mark')).toHaveTextContent('高亮');
  expect(container.querySelector('u')).toHaveTextContent('下划线');
});
it('keeps escaped markers, code, front matter, unknown directives and unsafe style values literal', () => {
  const source = '---\ncolor: !!red metadata!!\n---\n\n\\!!red escaped!! `!!red code!!` !!url(evil) nope!! !99 huge!\n\n:::unknown\nraw **text**\n:::\n\n```\n!!red fenced!!\n```';
  const { container } = render(<MarkdownPreviewContent analysis={analyzeMarkdown(source)} />);
  expect(container.querySelector('[style*="color: red"]')).toBeNull();
  expect(container.querySelector('[style*="99px"]')).toBeNull();
  expect(container.textContent).toContain('!!red escaped!!');
  expect(container.textContent).toContain(':::unknown');
  expect(container.textContent).toContain('!!red fenced!!');
  expect(container.querySelector('script,img[src],iframe')).toBeNull();
});
it('renders aligned blocks and panels through the same safe HTML export pipeline', async () => {
  const source = ':::center\n\n!!blue **居中**!!\n\n:::\n\n:::warning\n\n警告\n\n:::';
  const { container } = render(<MarkdownPreviewContent analysis={analyzeMarkdown(source)} />);
  expect(container.querySelector('.cherry-align')).toHaveStyle({ textAlign: 'center' });
  expect(container.querySelector('.markdown-alert-warning')).toHaveTextContent('警告');
  const html = new TextDecoder().decode((await convertMarkdownExport(source, '格式', 'html')).data);
  expect(html).toContain('text-align:center'); expect(html).toContain('color:blue'); expect(html).toContain('<strong>居中</strong>');
});
it('keeps unknown inline/block directives literal and excludes their internal URLs from export rewriting', () => {
  const source = '正文 :unknown[链接](https://example.com/inline)\n\n:::unknown\n[原文](https://example.com/raw)\n:::\n\n:::center\n[可识别链接](https://example.com/known)\n:::';
  const analysis = analyzeMarkdown(source);
  const { container } = render(<MarkdownPreviewContent analysis={analysis} />);
  expect(container.querySelector('p > pre')).toBeNull();
  expect(container.textContent).toContain(':unknown[链接]');
  expect(container.textContent).toContain(':::unknown');
  expect(analysis.exportTargets?.targets.map(target => target.url)).toEqual(['https://example.com/known']);
});
it.each<Exclude<MarkdownFormatAction, { kind: 'customColor' | 'toc' | 'bodyTabs' | 'bodyColumns' | 'bodyTimeline' }>>([
  { kind: 'heading', level: 3 }, { kind: 'inline', style: 'subscript' }, { kind: 'inline', style: 'underline' },
  { kind: 'color', color: 'blue' }, { kind: 'size', size: '24' }, { kind: 'align', align: 'center' },
  { kind: 'panel', tone: 'info' }, { kind: 'math', block: true }, { kind: 'diagram', diagram: 'flowchart' },
])('preserves CRLF/unknown text and one undo unit for $kind', action => {
  const original = '\ufeff前言 🧩  \r\n\r\n目标\r\n\r\n```unknown\r\n原文  \r\n```\r\n';
  const source = sourceHistory(markdownContent(original)), parent = document.createElement('div');
  const anchor = original.replace(/\r\n/g, '\n').indexOf('目标');
  const view = new EditorView({ parent, state: EditorState.create({ doc: original, selection: { anchor, head: anchor + 2 }, extensions: [history(), source.extensions, markdown({ base: markdownLanguage })] }) });
  try {
    expect(formatMarkdown(action)(view)).toBe(true);
    const next = view.state.field(source.source);
    expect(next).toContain('```unknown\r\n原文  \r\n```\r\n');
    expect(next).toContain('\ufeff前言 🧩  \r\n');
    expect(undoDepth(view.state)).toBe(1);
    const from = original.indexOf('目标');
    const patches = planMarkdownFormat({ source: original, selections: [{ anchor: from, head: from + 2 }], action, eol: 'crlf' });
    let planned = original;
    for (const patch of [...patches].reverse()) planned = planned.slice(0, patch.from) + patch.insert + planned.slice(patch.to);
    expect(planned).toBe(next);
    expect(undo(view)).toBe(true); expect(view.state.field(source.source)).toBe(original);
  } finally { view.destroy(); }
});
it('rejects split Unicode/CRLF boundaries and formatting inside code', () => {
  const base = { source: '🧩\r\n`code`', action: { kind: 'color' as const, color: 'blue' as const }, eol: 'crlf' as const };
  for (const anchor of [1, 3]) expect(() => planMarkdownFormat({ ...base, selections: [{ anchor, head: anchor }] })).toThrow('invalid_selection');
  expect(() => planMarkdownFormat({ ...base, selections: [{ anchor: 6, head: 7 }] })).toThrow('format_unavailable');
});
it('projects added inline formats in live editing and reveals raw syntax on selection without writing', () => {
  const doc = '!!blue **蓝色**!! !24 字号! x^2^ H^^2^^O ==高亮== /下划线/\n\n末尾';
  const source = sourceHistory(markdownContent(doc)), parent = document.createElement('div'); document.body.append(parent);
  const view = new EditorView({ parent, state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: [markdown({ base: markdownLanguage, extensions: cherryMarkdownSyntax }), history(), source.extensions,
    liveMarkdown({ noteId: 'test', current: () => true, composing: () => false, notice: () => undefined })] }) });
  try {
    ensureSyntaxTree(view.state, doc.length, 100); view.dispatch({ effects: refreshLiveMarkdown.of(null) });
    expect(parent.querySelector('.cm-live-sub')).not.toBeNull(); expect(parent.querySelector('.cm-live-sup')).not.toBeNull();
    expect(parent.querySelector('.cm-live-highlight')).not.toBeNull(); expect(parent.querySelector('.cm-live-underline')).not.toBeNull();
    expect(parent.textContent).not.toContain('!!blue');
    view.dispatch({ selection: { anchor: 5 } }); expect(parent.textContent).toContain('!!blue');
    expect(view.state.field(source.source)).toBe(doc); expect(undoDepth(view.state)).toBe(0);
  } finally { view.destroy(); parent.remove(); }
});
it('generates actual Mermaid templates for drawing and charts', () => {
  for (const diagram of Object.keys(diagramSources) as (keyof typeof diagramSources)[]) {
    const patches = planMarkdownFormat({ source: '', selections: [{ anchor: 0, head: 0 }], eol: 'lf', action: { kind: 'diagram', diagram } });
    const result = analyzeMarkdown(patches[0]!.insert);
    expect(result.ast.children[0]).toMatchObject({ type: 'code', lang: 'mermaid', value: diagramSources[diagram] });
  }
});
