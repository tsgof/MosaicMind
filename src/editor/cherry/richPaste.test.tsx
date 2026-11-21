// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { EditorView } from '@codemirror/view';
import { redo, undo, undoDepth } from '@codemirror/commands';
import { CherryMarkdownHost } from './CherryMarkdownHost';
import { createWorkspaceStore } from '../../state/workspace';
import { createMarkdownSettings } from '../markdownSettings';
import { markdownContent } from '../../domain/noteContent';
import { analyzeMarkdown } from '../../services/markdownPipeline';
import { createApplicationService, type Grant } from '../../application/service';
import { createMcpSession } from '../../application/mcp';
import { runMarkdownRichPasteTool } from '../../application/markdownRichPasteTool';
import { MemoryOperations } from '../../test/memoryOperations';
import { MemoryOrganization } from '../../test/memoryOrganization';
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
const source = '\ufeff前言 🧩  \r\n\r\n目标\r\n\r\n:unknown[末尾]  \r\n';
async function show(inputMode: 'standard' | 'compatible' = 'standard') {
  const note = { id: crypto.randomUUID(), projectId: null, title: '粘贴', content: { ...markdownContent(source), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } }, revision: 1, plainText: source, excerpt: '', createdAt: '', updatedAt: '', deletedAt: null };
  class Repository extends MemoryOrganization {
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
  const ui = render(<CherryMarkdownHost store={store} settings={settings} disabled={false} />);
  const editor = EditorView.findFromDOM(document.querySelector('.cm-editor')!)!;
  return { ...ui, editor, store, settings, repository, text: () => store.getState().session!.draft.content };
}
const paste = (target: HTMLElement, html: string, files: File[] = [], plain = '纯文本后备') => fireEvent.paste(target, { clipboardData: { files, getData: (type: string) => type === 'text/html' ? html : plain } });

it.each(['standard', 'compatible'] as const)('pastes rich content through %s input, renders it and undoes the complete patch across modes', async inputMode => {
  const c = await show(inputMode), body = screen.getByRole('textbox', { name: '笔记正文' });
  const from = c.editor.state.doc.toString().indexOf('目标');
  act(() => { c.editor.dispatch({ selection: { anchor: from, head: from + 2 } }); });
  expect(paste(body, '<p><b>Word 内容</b></p><table><tr><td>名称</td><td>值</td></tr><tr><td>甲 | 乙</td><td>42</td></tr></table>', [new File(['synthetic'], 'word.png')])).toBe(false);
  const applied = c.text();
  expect(applied).toMatchObject({ format: 'markdown', source: expect.stringContaining('**Word 内容**'), textFormat: { bom: true, eol: 'crlf' } });
  if (applied.format !== 'markdown') throw Error('expected Markdown');
  expect(applied.source.startsWith(source.slice(0, source.indexOf('目标')))).toBe(true);
  expect(applied.source.endsWith(source.slice(source.indexOf('目标') + 2))).toBe(true);
  expect(applied.source).toContain('甲 \\| 乙');
  expect(c.store.getState().resourceTasks.getState().phase).toBe('idle');
  await waitFor(() => expect(document.querySelector('.markdown-preview-body strong')).toHaveTextContent('Word 内容'));
  expect(undoDepth(c.editor.state)).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: '即时编辑' }));
  act(() => { undo(c.editor); }); expect(c.text()).toMatchObject({ source });
  act(() => { redo(c.editor); }); expect(c.text()).toEqual(applied);
  expect(EditorView.findFromDOM(document.querySelector('.cm-editor')!)).toBe(c.editor);
});

it('switches only the pasted CRLF range and unwinds each user action without affecting original bytes', async () => {
  const c = await show('compatible'), body = screen.getByRole('textbox', { name: '笔记正文' });
  const from = c.editor.state.doc.toString().indexOf('目标');
  act(() => { c.editor.dispatch({ selection: { anchor: from, head: from + 2 } }); });
  paste(body, '<b>粘贴 🧩</b>', [], '第一行\r\n第二行\r尾行 🧩');
  const rich = source.replace('目标', '**粘贴 🧩**');
  const plain = source.replace('目标', '第一行\r\n第二行\r\n尾行 🧩');
  expect(c.text()).toMatchObject({ source: rich });
  fireEvent.click(screen.getByText('Markdown', { selector: 'button' }));
  expect(undoDepth(c.editor.state)).toBe(1);
  fireEvent.click(screen.getByText('TEXT', { selector: 'button' }));
  expect(c.text()).toMatchObject({ source: plain });
  expect(undoDepth(c.editor.state)).toBe(2);
  act(() => { undo(c.editor); }); expect(c.text()).toMatchObject({ source: rich });
  expect(screen.queryByText('TEXT', { selector: 'button' })).not.toBeInTheDocument();
  act(() => { undo(c.editor); }); expect(c.text()).toMatchObject({ source });
  act(() => { redo(c.editor); redo(c.editor); }); expect(c.text()).toMatchObject({ source: plain });
});

it('rejects a queued switch after the native selection moved, even before CM receives a selection event', async () => {
  const c = await show('compatible'), body = screen.getByRole<HTMLTextAreaElement>('textbox', { name: '笔记正文' });
  paste(body, '<b>版本</b>', [], '版本');
  const pasted = c.text();
  // Moving the browser's selection does not immediately update the CodeMirror transaction.
  body.setSelectionRange(1, 7);
  fireEvent.click(screen.getByText('TEXT', { selector: 'button' }));
  expect(c.text()).toEqual(pasted);
  expect(screen.queryByText('TEXT', { selector: 'button' })).not.toBeInTheDocument();
});

it('leaves search, composition and plain-paste native; blocks read-only and oversized rich paste without editing', async () => {
  const c = await show(), body = screen.getByRole('textbox', { name: '笔记正文' });
  fireEvent.click(screen.getByRole('button', { name: '查找替换' }));
  expect(paste(screen.getByRole('textbox', { name: '查找文本' }), '<b>搜索</b>')).toBe(true);
  fireEvent.keyDown(screen.getByRole('textbox', { name: '查找文本' }), { key: 'Escape' });
  fireEvent.compositionStart(body); paste(body, '<b>候选</b>'); expect(c.text()).toMatchObject({ source }); fireEvent.compositionEnd(body);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
  fireEvent.keyDown(body, { key: 'V', ctrlKey: true, shiftKey: true });
  paste(body, '<b>纯文本</b>'); fireEvent.keyUp(body, { key: 'Shift' });
  expect(c.text()).toMatchObject({ source: '纯文本后备' + source });
  act(() => { undo(c.editor); });
  expect(paste(body, '<p>' + 'a'.repeat(1048577) + '</p>')).toBe(false);
  expect(screen.getByText(/富内容或原文超过容量限制/)).toBeVisible();
  expect(c.text()).toMatchObject({ source });
  c.rerender(<CherryMarkdownHost store={c.store} settings={c.settings} disabled />);
  expect(paste(body, '<b>只读</b>')).toBe(false); expect(c.text()).toMatchObject({ source });
});

it('MCP shares real mounted source/undo with permissions, conflicts, cancellation, receipts and original retry', async () => {
  const c = await show(), session = c.store.getState().session!;
  let grant: Grant | null = { clientId: 'synthetic-paste', projectId: null, objects: 'all', actions: ['read', 'draft_read', 'edit'] };
  const service = createApplicationService(c.repository, c.store, () => grant);
  const mcp = createMcpSession(service, { markdownFormatting: true }); dispose.push(mcp.dispose);
  const args = { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision,
    operationId: crypto.randomUUID(), plan: { source, from: source.indexOf('目标'), to: source.indexOf('目标') + 2, html: '<b>工具粘贴</b>', eol: 'crlf' } };
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'paste', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  let first: Awaited<ReturnType<typeof runMarkdownRichPasteTool>> | undefined;
  await act(async () => { first = await runMarkdownRichPasteTool(service.run, args); });
  expect(first!.result.state).toBe('draft_applied');
  expect(c.text()).toMatchObject({ source: source.replace('目标', '**工具粘贴**') });
  expect(await runMarkdownRichPasteTool(service.run, args)).toEqual(first);
  expect((await service.run('operations_get', { projectId: null, operationId: args.operationId })).state).toBe('draft_applied');
  expect((await service.run('operations_retry', { projectId: null, operationId: args.operationId })).state).toBe('draft_applied');
  const rpc = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'markdown_rich_paste_v1', arguments: args } });
  expect(rpc).toMatchObject({ result: { structuredContent: first } });
  expect((await runMarkdownRichPasteTool(service.run, { ...args, operationId: crypto.randomUUID() })).result.state).toBe('conflict');
  const controller = new AbortController(); controller.abort();
  expect((await runMarkdownRichPasteTool(service.run, { ...args, operationId: crypto.randomUUID() }, controller.signal)).result.state).toBe('cancelled');
  grant = null;
  expect((await runMarkdownRichPasteTool(service.run, { ...args, operationId: crypto.randomUUID() })).result.error?.code).toBe('permission_denied');
  act(() => { undo(c.editor); }); expect(c.text()).toMatchObject({ source });
});
