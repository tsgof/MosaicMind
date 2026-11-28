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
import type { NoteRepository } from '../../repositories/noteRepository';
import { analyzeMarkdown } from '../../services/markdownPipeline';
import { markdownEditor } from '../../application/editorPort';
import { createApplicationService, type Grant } from '../../application/service';
import { createMcpSession } from '../../application/mcp';
import { MemoryOperations } from '../../test/memoryOperations';
import { MemoryOrganization } from '../../test/memoryOrganization';
import { listenForWorkspaceClose } from '../../lifecycle/closeWorkspace';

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
const source = '\ufeff前言 🧩  \r\n\r\n| A | B |\r\n| :--- | ---: |\r\n| **保留** | 42 |\r\n\r\n:unknown[末尾]  \r\n';
async function show(options: { direct?: boolean; source?: string } = {}) {
  const body = options.source ?? source;
  const note = { id: crypto.randomUUID(), projectId: null, title: '表格', content: { ...markdownContent(body), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } }, revision: 1, plainText: body, excerpt: '', createdAt: '', updatedAt: '', deletedAt: null };
  class Repository extends MemoryOrganization {
    records = new Map([[note.id, note]]);
    operations = new MemoryOperations();
    async get() { return note; }
    override async find() { return note; }
  }
  const repository = new Repository();
  const store = createWorkspaceStore(repository as unknown as NoteRepository, 60000);
  await store.getState().openNote(note.id); dispose.push(() => store.getState().dispose());
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => undefined }));
  await settings.getState().change({ inputMode: 'standard' });
  const ui = render(<CherryMarkdownHost store={store} settings={settings} disabled={false} />);
  const editor = EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))!;
  if (!options.direct) fireEvent.click(screen.getByRole('button', { name: '可视表格' }));
  return { ...ui, store, settings, editor, note, repository, text: () => store.getState().session!.draft.content };
}
it('stages visible cells/structure, applies one transaction and preserves editor, source metadata and undo across modes', async () => {
  const c = await show();
  fireEvent.change(screen.getByRole('textbox', { name: '第1行 第1列' }), { target: { value: '改动 | 🧩' } });
  fireEvent.focus(screen.getByRole('textbox', { name: '第1行 第1列' }));
  fireEvent.click(screen.getByRole('button', { name: '下方插入行' }));
  fireEvent.change(screen.getByRole('textbox', { name: '第2行 第2列' }), { target: { value: '新增' } });
  fireEvent.focus(screen.getByRole('textbox', { name: '第2行 第2列' }));
  fireEvent.change(screen.getByRole('combobox', { name: '当前列对齐' }), { target: { value: 'center' } });
  expect(c.text()).toMatchObject({ source }); expect(undoDepth(c.editor.state)).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: '应用到正文' }));
  expect(c.text()).toMatchObject({ source: source.replace('| :--- | ---: |\r\n| **保留** | 42 |', '| :--- | :---: |\r\n| 改动 \\| 🧩 | 42 |\r\n|  | 新增 |'), textFormat: { bom: true, eol: 'crlf' } });
  expect(undoDepth(c.editor.state)).toBe(1);
  expect(screen.getByRole('combobox', { name: '当前列对齐' })).toHaveValue('center');
  for (const name of ['即时编辑', '源码', '分栏']) fireEvent.click(screen.getByRole('button', { name }));
  expect(EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))).toBe(c.editor);
  act(() => undo(c.editor)); expect(c.text()).toMatchObject({ source });
  act(() => redo(c.editor)); expect(c.text()).not.toMatchObject({ source });
});
it('protects unapplied cells against document navigation and normal window close', async () => {
  const c = await show();
  fireEvent.change(screen.getByRole('textbox', { name: '第1行 第1列' }), { target: { value: '不能丢失' } });
  await act(async () => { await c.store.getState().closeNote(); });
  expect(c.store.getState().active?.id).toBe(c.note.id);
  expect(c.store.getState().error).toContain('表格有待应用修改');
  const destroy = vi.fn();
  let handler: ((event: { preventDefault(): void }) => Promise<void>) | undefined;
  dispose.push(await listenForWorkspaceClose(c.store, { onCloseRequested: async next => { handler = next; return () => {}; }, destroy }));
  await act(async () => { await handler!({ preventDefault() {} }); });
  expect(destroy).not.toHaveBeenCalled(); expect(c.store.getState().closing).toBe(false);
  expect(screen.getByRole('textbox', { name: '第1行 第1列' })).toHaveValue('不能丢失');
  fireEvent.click(screen.getByRole('button', { name: '放弃修改并重新载入' }));
  await act(async () => { await handler!({ preventDefault() {} }); });
  expect(destroy).toHaveBeenCalledOnce();
});
it('retains staged cell content when an external write invalidates the snapshot; discard is explicit', async () => {
  const c = await show();
  fireEvent.change(screen.getByRole('textbox', { name: '第1行 第1列' }), { target: { value: '我的草稿' } });
  act(() => { expect(markdownEditor(c.store)!.patch([{ from: 1, to: 3, expected: '前言', insert: '外部' }])).toBe(true); });
  expect(screen.getByRole('textbox', { name: '第1行 第1列' })).toHaveValue('我的草稿');
  expect(screen.getByRole('button', { name: '应用到正文' })).toBeDisabled();
  expect(screen.getByRole('alert')).toHaveTextContent('正文已改变');
  fireEvent.click(screen.getByRole('button', { name: '关闭表格编辑' }));
  expect(screen.getByRole('button', { name: '继续编辑' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '继续编辑' }));
  fireEvent.click(screen.getByRole('button', { name: '放弃修改并重新载入' }));
  expect(screen.getByRole('textbox', { name: '第1行 第1列' })).toHaveValue('**保留**');
  expect(c.text()).toMatchObject({ source: source.replace('前言', '外部') });
});
it('blocks composition, modal, readonly and reading-preview writes while preserving the draft', async () => {
  const c = await show(), cell = screen.getByRole('textbox', { name: '第1行 第1列' });
  fireEvent.compositionStart(cell);
  fireEvent.change(cell, { target: { value: '中文候选' } });
  fireEvent.click(screen.getByRole('button', { name: '应用到正文' }));
  fireEvent.keyDown(cell, { key: 'Enter', ctrlKey: true, isComposing: true });
  expect(c.text()).toMatchObject({ source });
  fireEvent.compositionEnd(cell); await waitFor(() => expect(c.store.getState().session!.composing).toBe(false));
  c.rerender(<CherryMarkdownHost store={c.store} settings={c.settings} disabled={true} />);
  expect(screen.getByRole('button', { name: '应用到正文' })).toBeDisabled(); expect(cell).toHaveValue('中文候选');
  c.rerender(<CherryMarkdownHost store={c.store} settings={c.settings} disabled={false} />);
  fireEvent.click(screen.getByRole('button', { name: '阅读预览' }));
  expect(screen.getByRole('button', { name: '应用到正文' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '分栏' }));
  const dialog = document.createElement('dialog'); dialog.setAttribute('open', ''); document.body.append(dialog);
  fireEvent.click(screen.getByRole('button', { name: '应用到正文' }));
  expect(c.text()).toMatchObject({ source }); expect(cell).toHaveValue('中文候选'); dialog.remove();
  fireEvent.keyDown(cell, { key: 'Enter', ctrlKey: true });
  expect(c.text()).toMatchObject({ source: source.replace('**保留**', '中文候选') });
});
it('applies the MCP table tool through the real mounted adapter and synchronizes the UI with one undo', async () => {
  const c = await show();
  const grant: Grant = { clientId: 'table-test', projectId: null, objects: 'all', actions: ['read', 'draft_read', 'edit'] };
  const service = createApplicationService(c.repository as unknown as NoteRepository, c.store, () => grant);
  const mcp = createMcpSession(service, { markdownFormatting: true }); dispose.push(mcp.dispose);
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'table', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const session = c.store.getState().session!;
  const args = { projectId: null, noteId: c.note.id, sessionId: session.sessionId, operationId: crypto.randomUUID(), expectedRevision: 1, localVersion: session.localVersion,
    plan: { source, tableFrom: source.indexOf('| A'), actions: [{ kind: 'set_cell', row: 1, column: 1, value: '99' }] } };
  let result: unknown;
  await act(async () => { result = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'markdown_table_v1', arguments: args } }); });
  expect(result).toMatchObject({ result: { structuredContent: { state: 'draft_applied' }, isError: false } });
  expect(c.text()).toMatchObject({ source: source.replace('42', '99') });
  expect(undoDepth(c.editor.state)).toBe(1);
  await waitFor(() => expect(document.querySelector('.markdown-preview-body td:last-child')).toHaveTextContent('99'));
  act(() => undo(c.editor)); expect(c.text()).toMatchObject({ source });
});

it('edits the selected duplicate preview table and restores exact CRLF source with one undo', async () => {
  const table = '| A | B |\r\n| :--- | ---: |\r\n| **保留** | 42 |';
  const original = source + '\r\n' + table + '\r\n';
  const c = await show({ direct: true, source: original });
  const triggers = await screen.findAllByRole('button', { name: '行列操作' });
  expect(triggers).toHaveLength(2);
  fireEvent.click(triggers[1]!);
  expect(screen.getByRole('button', { name: '上方插入行' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '删除行' })).toBeDisabled();
  fireEvent.click(screen.getAllByRole('cell', { name: '42' })[1]!);
  expect(screen.getByRole('combobox', { name: '目标行' })).toHaveValue('1');
  expect(screen.getByRole('combobox', { name: '目标列' })).toHaveValue('1');
  expect(c.text()).toMatchObject({ source: original });
  fireEvent.click(screen.getByRole('button', { name: '居中' }));
  expect(c.text()).toMatchObject({ source: source + '\r\n' + table.replace('---: |', ':---: |') + '\r\n' });
  expect(triggers[1]).toHaveFocus();
  expect(undoDepth(c.editor.state)).toBe(1);
  act(() => undo(c.editor));
  expect(c.text()).toMatchObject({ source: original });
});

it('rejects stale actions and IME writes; preserves unapplied table panel input', async () => {
  const c = await show({ direct: true });
  const trigger = await screen.findByRole('button', { name: '行列操作' });
  const remove = () => screen.getByRole('button', { name: '删除列' });
  fireEvent.click(trigger);
  act(() => {
    expect(markdownEditor(c.store)!.patch([{ from: 1, to: 3, expected: '前言', insert: '外部' }])).toBe(true);
    fireEvent.click(remove());
  });
  const updated = source.replace('前言', '外部');
  expect(c.text()).toMatchObject({ source: updated });
  expect(screen.getByRole('alert')).toHaveTextContent('正文已改变');
  await waitFor(() => expect(screen.getByRole('region', { name: 'Markdown 预览' })).toHaveAttribute('aria-busy', 'false'));
  fireEvent.click(trigger);
  const body = screen.getByRole('textbox', { name: '笔记正文' });
  fireEvent.compositionStart(body);
  fireEvent.click(remove());
  expect(c.text()).toMatchObject({ source: updated });
  expect(screen.getByRole('alert')).toHaveTextContent('候选输入');
  fireEvent.compositionEnd(body);
  await waitFor(() => expect(c.store.getState().session?.composing).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: '编辑表格' }));
  const cell = screen.getByRole('textbox', { name: '第1行 第1列' });
  fireEvent.change(cell, { target: { value: '暂存输入' } });
  fireEvent.click(trigger);
  expect(screen.getByRole('alert')).toHaveTextContent('关闭当前对象面板');
  expect(cell).toHaveValue('暂存输入');
  expect(c.text()).toMatchObject({ source: updated });
});
