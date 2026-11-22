// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { EditorView } from '@codemirror/view';
import { undo } from '@codemirror/commands';
import { CherryMarkdownHost } from './CherryMarkdownHost';
import { MarkdownPreviewContent } from '../MarkdownPreview';
import { createWorkspaceStore } from '../../state/workspace';
import { createMarkdownSettings } from '../markdownSettings';
import { markdownContent } from '../../domain/noteContent';
import { analyzeMarkdown } from '../../services/markdownPipeline';
import { convertMarkdownExport } from '../../services/markdownFormatExport';
import { planMarkdownToc } from '../markdownFormatting';
import { createApplicationService, type Grant } from '../../application/service';
import { createMcpSession } from '../../application/mcp';
import { runMarkdownTocTool, runMarkdownTocQueryTool, markdownTocDescriptor, markdownTocQueryDescriptor } from '../../application/markdownTocTool';
import { MemoryOperations } from '../../test/memoryOperations';
import { MemoryOrganization } from '../../test/memoryOrganization';
import { MemoryNavigationRepository } from '../../repositories/navigationRepository';
import type { NoteDraft } from '../../domain/notes';

vi.mock('../../services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: () => ({
  analyze: async (request: { source: string; noteId: string; localVersion: number }) => ({ ...request, analysis: analyzeMarkdown(request.source) }), dispose() {},
}) }));
beforeAll(() => {
  const rect = new DOMRect(0, 0, 100, 20);
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ 0: rect, length: 1, item: () => rect }) });
});
const dispose: (() => void)[] = [];
afterEach(() => { cleanup(); dispose.splice(0).forEach(stop => stop()); });
const source = '\ufeff前言 🧩  \r\n\r\n# **重复**\r\n\r\n### 子节\r\n\r\n# 重复\r\n\r\n:unknown[末尾]  \r\n';
async function show(inputMode: 'standard' | 'compatible' = 'standard') {
  const note = { id: crypto.randomUUID(), projectId: null, title: '目录', content: { ...markdownContent(source), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } }, revision: 1, plainText: source, excerpt: '', createdAt: '', updatedAt: '', deletedAt: null };
  class Repository extends MemoryOrganization {
    navigation = new MemoryNavigationRepository();
    records = new Map([[note.id, note]]); operations = new MemoryOperations();
    async get() { return note; }
    override async find() { return note; }
    async list() { return [...this.records.values()]; }
    async create(draft: NoteDraft) { return { ...note, ...draft, id: crypto.randomUUID() }; }
    async save(_id: string, draft: NoteDraft) { return { ...note, ...draft, revision: note.revision + 1 }; }
    async setDeleted() { return note; }
  }
  const repository = new Repository(), store = createWorkspaceStore(repository, 60000);
  await store.getState().openNote(note.id); dispose.push(() => store.getState().dispose());
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => undefined }));
  await settings.getState().change({ inputMode });
  render(<CherryMarkdownHost store={store} settings={settings} disabled={false} />);
  const editor = EditorView.findFromDOM(document.querySelector('.cm-editor')!)!;
  return { editor, store, repository, text: () => store.getState().session!.draft.content };
}
it.each(['[toc]', '[TOC]', '[[toc]]', '【【TOC】】'])('renders %s with distinct duplicate anchors and valid skipped-level lists', async marker => {
  const analysis = analyzeMarkdown(marker + '\n\n' + source);
  const { container } = render(<MarkdownPreviewContent analysis={analysis} />);
  const toc = screen.getByRole('navigation', { name: '自动目录' }), links = within(toc).getAllByRole('link');
  expect(links.map(link => link.textContent)).toEqual(['重复', '子节', '重复']);
  expect(new Set(links.map(link => link.getAttribute('href'))).size).toBe(3);
  for (const link of links) expect(container.querySelector(link.getAttribute('href')!)).toBeTruthy();
  expect(toc.querySelector('ul > ul')).toBeNull();
  const html = new TextDecoder().decode((await convertMarkdownExport(marker + '\n\n' + source, '目录', 'html')).data);
  const exported = new DOMParser().parseFromString(html, 'text/html');
  for (const link of exported.querySelectorAll('nav a')) expect(exported.querySelector(link.getAttribute('href')!)).toBeTruthy();
  expect(exported.querySelectorAll('nav a')).toHaveLength(3);
});
it('keeps code, escaped markers, front matter and ordinary prose literal', () => {
  const input = '---\n[toc]\n---\n\n`[toc]`\n\n\\[toc]\n\n文本 [toc]\n\n```md\n[toc]\n# 假标题\n```\n\n    [toc]\n\n:::unknown\n# 未知块标题\n[toc]\n:::\n\n# 真标题';
  const { container } = render(<MarkdownPreviewContent analysis={analyzeMarkdown(input)} />);
  expect(container.querySelector('nav')).toBeNull();
  expect(container.textContent).toContain('[toc]');
  expect(analyzeMarkdown(input).derived?.outline.map(entry => entry.text)).toEqual(['真标题']);
});
it('shows an empty outline truthfully', () => {
  render(<MarkdownPreviewContent analysis={analyzeMarkdown('[toc]')} />);
  expect(screen.getByRole('navigation', { name: '自动目录' })).toHaveTextContent('正文没有标题。');
});
it.each(['standard', 'compatible'] as const)('opens the merged left outline without a marker and follows %s selection', async inputMode => {
  const c = await show(inputMode);
  expect(screen.queryByRole('navigation', { name: '当前文档目录' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '展开文档目录' }));
  const nav = screen.getByRole('navigation', { name: '当前文档目录' });
  await waitFor(() => expect(within(nav).getAllByRole('button')).toHaveLength(3));
  expect(screen.queryByRole('navigation', { name: '自动目录' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '收起文档目录' })).toHaveAttribute('aria-expanded', 'true');
  expect(c.text()).toMatchObject({ source });
  const target = c.editor.state.doc.line(9).from;
  act(() => { c.editor.dispatch({ selection: { anchor: target } }); });
  await waitFor(() => expect(within(nav).getAllByRole('button')[2]).toHaveAttribute('aria-current', 'location'));
  fireEvent.click(screen.getByRole('button', { name: '收起文档目录' }));
  expect(screen.queryByRole('navigation', { name: '当前文档目录' })).not.toBeInTheDocument();
  expect(c.editor.state.selection.main.head).toBe(target);
  fireEvent.click(screen.getByRole('button', { name: '展开文档目录' }));
  const current = within(screen.getByRole('navigation', { name: '当前文档目录' })).getAllByRole('button')[2]!;
  expect(current).toHaveAttribute('aria-current', 'location');
  expect(EditorView.findFromDOM(document.querySelector('.cm-editor')!)).toBe(c.editor);
  expect(c.text()).toMatchObject({ source });
  fireEvent.click(within(screen.getByRole('navigation', { name: '当前文档目录' })).getAllByRole('button')[1]!);
  await waitFor(() => expect(c.editor.state.doc.lineAt(c.editor.state.selection.main.head).text).toBe('### 子节'));
  expect(c.text()).toMatchObject({ source });
});
it('updates sidebar labels from edits and preserves the old outline while waiting without allowing stale navigation', async () => {
  const c = await show();
  fireEvent.click(screen.getByRole('button', { name: '展开文档目录' }));
  const nav = screen.getByRole('navigation', { name: '当前文档目录' });
  await waitFor(() => expect(within(nav).getAllByRole('button')).toHaveLength(3));
  act(() => { c.editor.dispatch({ changes: { from: 0, insert: '# 新标题\n\n' }, selection: { anchor: 0 } }); });
  const stale = within(nav).getAllByRole('button')[2]!;
  expect(nav).toHaveAttribute('aria-busy', 'true');
  expect(stale).toBeDisabled();
  fireEvent.click(stale);
  expect(c.editor.state.selection.main.head).toBe(0);
  await waitFor(() => expect(within(nav).getByRole('button', { name: '新标题' })).toBeEnabled());
  act(() => { undo(c.editor); });
  await waitFor(() => expect(within(nav).queryByRole('button', { name: '新标题' })).not.toBeInTheDocument());
  expect(c.text()).toMatchObject({ source });
});
it('includes Setext and all ATX levels without activating heading markup', () => {
  const input = '[toc]\n\nSetext\n======\n\n' + [1, 2, 3, 4, 5, 6].map(level => '#'.repeat(level) + ' !!red **层级**!!').join('\n\n');
  const { container } = render(<MarkdownPreviewContent analysis={analyzeMarkdown(input)} />);
  const links = within(screen.getByRole('navigation', { name: '自动目录' })).getAllByRole('link');
  expect(links).toHaveLength(7);
  expect(links.map(link => link.textContent)).toEqual(['Setext', ...Array<string>(6).fill('层级')]);
  for (const link of links) expect(container.querySelector(link.getAttribute('href')!)).toBeTruthy();
});
it('protects composition and refuses stale preview navigation', async () => {
  const c = await show();
  fireEvent.click(screen.getByRole('button', { name: '插入' })); fireEvent.click(screen.getByRole('button', { name: '自动目录' }));
  const toc = await screen.findByRole('navigation', { name: '自动目录' });
  act(() => { c.editor.dispatch({ selection: { anchor: 0 } }); });
  const body = screen.getByRole('textbox', { name: '笔记正文' });
  fireEvent.compositionStart(body);
  fireEvent.click(within(toc).getAllByRole('link')[2]!);
  expect(c.editor.state.selection.main.head).toBe(0);
  fireEvent.compositionEnd(body);
  act(() => { c.editor.dispatch({ changes: { from: c.editor.state.doc.length, insert: '\n更新正文' } }); });
  fireEvent.click(within(toc).getAllByRole('link')[2]!);
  expect(c.editor.state.selection.main.head).toBe(0);
  expect(screen.getByText('目录正在更新，请稍后定位。')).toBeVisible();
});
it.each(['standard', 'compatible'] as const)('inserts through %s UI, updates, navigates and undoes across modes without changing original bytes', async inputMode => {
  const c = await show(inputMode);
  fireEvent.click(screen.getByRole('button', { name: '插入' }));
  fireEvent.click(screen.getByRole('button', { name: '自动目录' }));
  await screen.findByRole('navigation', { name: '自动目录' });
  const applied = c.text(); expect(applied).toMatchObject({ source: expect.stringContaining('[toc]\r\n'), textFormat: { bom: true, eol: 'crlf' } });
  const before = c.editor;
  fireEvent.click(within(screen.getByRole('navigation', { name: '自动目录' })).getAllByRole('link')[2]!);
  expect(c.editor.state.doc.lineAt(c.editor.state.selection.main.head).text).toBe('# 重复');
  expect(c.text()).toEqual(applied);
  for (const mode of ['源码', '即时编辑', '分栏', '阅读预览']) fireEvent.click(screen.getByRole('button', { name: mode }));
  expect(EditorView.findFromDOM(document.querySelector('.cm-editor')!)).toBe(before);
  fireEvent.click(screen.getByRole('button', { name: '分栏' }));
  fireEvent.click(screen.getByRole('button', { name: '撤销编辑' }));
  expect(c.text()).toMatchObject({ source });
  fireEvent.click(screen.getByRole('button', { name: '重做编辑' }));
  expect(c.text()).toEqual(applied);
  act(() => { c.editor.dispatch({ changes: { from: c.editor.state.doc.length, insert: '\n# 新标题' } }); });
  await waitFor(() => expect(within(screen.getByRole('navigation', { name: '自动目录' })).getAllByRole('link')).toHaveLength(4));
});
it('rejects invalid Unicode/CRLF boundaries, code and multiple selections', () => {
  const plan = { source, selections: [{ anchor: 0, head: 0 }], action: { kind: 'toc' as const }, eol: 'crlf' as const };
  for (const anchor of [source.indexOf('🧩') + 1, source.indexOf('\r\n') + 1]) expect(() => planMarkdownToc({ ...plan, selections: [{ anchor, head: anchor }] })).toThrow();
  expect(() => planMarkdownToc({ ...plan, selections: [{ anchor: 0, head: 0 }, { anchor: 2, head: 2 }] })).toThrow();
  expect(() => planMarkdownToc({ ...plan, source: '```\ncode\n```', selections: [{ anchor: 5, head: 5 }] })).toThrow();
});
it('exposes separate MCP descriptors and shares permissions, conflict, cancellation, idempotency, task receipts and UI undo', async () => {
  const c = await show(), session = c.store.getState().session!;
  let grant: Grant | null = { clientId: 'toc-test', projectId: null, objects: 'all', actions: ['read', 'draft_read', 'edit', 'save'] };
  const service = createApplicationService(c.repository, c.store, () => grant), mcp = createMcpSession(service, { markdownFormatting: true });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'toc', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const args = { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision,
    operationId: crypto.randomUUID(), plan: { source, selections: [{ anchor: 0, head: 0 }], action: { kind: 'toc' }, eol: 'crlf' } };
  let first: Awaited<ReturnType<typeof runMarkdownTocTool>>;
  await act(async () => { first = await runMarkdownTocTool(service.run, args); });
  expect(first!.state).toBe('draft_applied');
  expect(await runMarkdownTocTool(service.run, args)).toEqual(first!);
  expect((await service.run('operations_get', { projectId: null, operationId: args.operationId })).state).toBe('draft_applied');
  expect((await service.run('operations_retry', { projectId: null, operationId: args.operationId })).state).toBe('draft_applied');
  const rpc = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'markdown_toc_v1', arguments: args } });
  expect(rpc).toMatchObject({ result: { structuredContent: first! } });
  const snapshot = { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision };
  const query = await runMarkdownTocQueryTool(service.run, snapshot);
  expect(query.entries.map(entry => entry.kind)).toEqual(['toc', 'heading', 'heading', 'heading']);
  expect((await runMarkdownTocTool(service.run, { ...args, operationId: crypto.randomUUID() })).state).toBe('conflict');
  const controller = new AbortController(); controller.abort();
  expect((await runMarkdownTocQueryTool(service.run, snapshot, controller.signal)).entries).toEqual([]);
  expect((await runMarkdownTocTool(service.run, { ...args, operationId: crypto.randomUUID() }, controller.signal)).state).toBe('cancelled');
  grant = null;
  expect((await runMarkdownTocQueryTool(service.run, snapshot)).entries).toEqual([]);
  expect((await runMarkdownTocTool(service.run, { ...args, operationId: crypto.randomUUID() })).error?.code).toBe('permission_denied');
  expect(markdownTocDescriptor().name).toBe('markdown_toc_v1'); expect(markdownTocQueryDescriptor().annotations.readOnlyHint).toBe(true);
  act(() => { undo(c.editor); }); expect(c.text()).toMatchObject({ source });
});
