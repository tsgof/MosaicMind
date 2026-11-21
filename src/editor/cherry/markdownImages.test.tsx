// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { EditorView } from '@codemirror/view';
import { redo, undo, undoDepth } from '@codemirror/commands';
import { DocumentResourceControl } from '../../DocumentResourceDialog';
import type { ResourceFiles } from '../../services/documentResources';
import type { ResourceRequest } from '../../domain/documentResources';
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
import { managedImageCache } from '../../services/resourceResolver';
import { listenForWorkspaceClose } from '../../lifecycle/closeWorkspace';
import { runMarkdownImageTool } from '../../application/markdownImageTool';
import { runMarkdownImageQueryTool } from '../../application/markdownImageQueryTool';

vi.mock('../../services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: () => ({
  analyze: async (request: { source: string; noteId: string; localVersion: number }) => ({ ...request, analysis: analyzeMarkdown(request.source) }), dispose() {},
}) }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open'); };
  const rect = new DOMRect(0, 0, 100, 20);
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ 0: rect, length: 1, item: () => rect }) });
});
const dispose: (() => void)[] = [];
afterEach(() => { cleanup(); dispose.splice(0).forEach(stop => stop()); managedImageCache.clear(); });
const resource = '12345678-1234-1234-1234-123456789abc';
const image = `![说明 🧩](mosaicmind-resource:${resource} "title")`;
const source = `\ufeff前言 🧩  \r\n\r\n${image}\r\n\r\n:unknown[末尾]  \r\n`;
async function show(resources?: Parameters<typeof createWorkspaceStore>[3]) {
  const note = { id: crypto.randomUUID(), projectId: null, title: '图片', content: { ...markdownContent(source), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } }, revision: 1, plainText: source, excerpt: '', createdAt: '', updatedAt: '', deletedAt: null };
  class Repository extends MemoryOrganization {
    records = new Map([[note.id, note]]);
    operations = new MemoryOperations();
    async get() { return note; }
    override async find() { return note; }
  }
  const repository = new Repository();
  const store = createWorkspaceStore(repository as unknown as NoteRepository, 60000, undefined, resources);
  await store.getState().openNote(note.id); dispose.push(() => store.getState().dispose());
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => undefined }));
  await settings.getState().change({ inputMode: 'standard' });
  const component = (disabled: boolean) => <><CherryMarkdownHost store={store} settings={settings} disabled={disabled} />{resources && <DocumentResourceControl store={store} />}</>;
  const ui = render(component(false));
  const editor = EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))!;
  fireEvent.click(screen.getByRole('button', { name: '图片调整' }));
  return { ...ui, component, store, settings, editor, note, repository, text: () => store.getState().session!.draft.content };
}
const width = () => screen.getByRole('spinbutton', { name: '图片宽度' });
const apply = () => fireEvent.click(screen.getByRole('button', { name: '应用图片调整' }));
it('stages size/alignment, applies through the mounted adapter once and preserves source metadata/undo across modes', async () => {
  const c = await show();
  fireEvent.change(width(), { target: { value: '320' } });
  fireEvent.change(screen.getByRole('combobox', { name: '图片对齐' }), { target: { value: 'center' } });
  expect(c.text()).toMatchObject({ source }); expect(undoDepth(c.editor.state)).toBe(0);
  expect(document.querySelector('.image-editor-preview .managed-resource-image')).toHaveStyle({ width: '320px', marginLeft: 'auto', marginRight: 'auto' });
  apply();
  const changed = source.replace(image, `:image[${image}]{width="320px" align="center"}`);
  expect(c.text()).toMatchObject({ source: changed, textFormat: { bom: true, eol: 'crlf' } });
  expect(undoDepth(c.editor.state)).toBe(1);
  await waitFor(() => expect(document.querySelector('.markdown-preview-body .managed-resource-image')).toHaveStyle({ width: '320px' }));
  for (const name of ['即时编辑', '源码', '分栏']) fireEvent.click(screen.getByRole('button', { name }));
  expect(EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))).toBe(c.editor);
  act(() => undo(c.editor)); expect(c.text()).toMatchObject({ source });
  act(() => redo(c.editor)); expect(c.text()).toMatchObject({ source: changed });
});
it('retains unapplied size during stale external edits, navigation and normal close', async () => {
  const c = await show(); fireEvent.change(width(), { target: { value: '240' } });
  await act(async () => { await c.store.getState().closeNote(); });
  expect(c.store.getState().error).toContain('图片有待应用修改');
  const destroy = vi.fn(); let closeHandler: ((event: { preventDefault(): void }) => Promise<void>) | undefined;
  dispose.push(await listenForWorkspaceClose(c.store, { onCloseRequested: async handler => { closeHandler = handler; return () => {}; }, destroy }));
  await act(async () => { await closeHandler!({ preventDefault() {} }); });
  expect(destroy).not.toHaveBeenCalled(); expect(width()).toHaveValue(240);
  act(() => { expect(markdownEditor(c.store)!.patch([{ from: 1, to: 3, expected: '前言', insert: '外部' }])).toBe(true); });
  expect(screen.getByRole('button', { name: '应用图片调整' })).toBeDisabled(); expect(width()).toHaveValue(240);
  fireEvent.click(screen.getByRole('button', { name: '关闭图片调整' }));
  expect(screen.getByRole('button', { name: '继续调整' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '继续调整' }));
  fireEvent.click(screen.getByRole('button', { name: '放弃图片修改并重新载入' }));
  expect(width()).toHaveValue(null); expect(c.text()).toMatchObject({ source: source.replace('前言', '外部') });
});
it('protects real composition, modals, readonly and reading mode; applies only after guards clear', async () => {
  const c = await show(); fireEvent.compositionStart(width()); fireEvent.change(width(), { target: { value: '200' } }); apply();
  fireEvent.keyDown(width(), { key: 'Enter', ctrlKey: true, isComposing: true }); expect(c.text()).toMatchObject({ source });
  fireEvent.compositionEnd(width()); await waitFor(() => expect(c.store.getState().session!.composing).toBe(false));
  c.rerender(<CherryMarkdownHost store={c.store} settings={c.settings} disabled={true} />); apply(); expect(c.text()).toMatchObject({ source });
  c.rerender(<CherryMarkdownHost store={c.store} settings={c.settings} disabled={false} />);
  fireEvent.click(screen.getByRole('button', { name: '阅读预览' })); apply(); expect(c.text()).toMatchObject({ source });
  fireEvent.click(screen.getByRole('button', { name: '分栏' }));
  const modal = document.createElement('dialog'); modal.setAttribute('open', ''); document.body.append(modal); apply(); expect(c.text()).toMatchObject({ source }); modal.remove();
  apply(); expect(c.text()).toMatchObject({ source: source.replace(image, `:image[${image}]{width="200px" align="inline"}`) });
});
it('deletes just the reference with one undo and rejects invalid widths visibly', async () => {
  const c = await show(); fireEvent.change(width(), { target: { value: '4097' } });
  expect(screen.getByRole('button', { name: '应用图片调整' })).toBeDisabled(); expect(screen.getByRole('alert')).toHaveTextContent('4096');
  fireEvent.click(screen.getByRole('button', { name: '删除此处引用' })); apply();
  expect(c.text()).toMatchObject({ source: source.replace(image, '') }); expect(undoDepth(c.editor.state)).toBe(1);
  act(() => undo(c.editor)); expect(c.text()).toMatchObject({ source });
});
it('MCP query/edit/reset/delete share the real UI, permission, conflict, cancellation and idempotent task path', async () => {
  const c = await show(); let grant: Grant | null = { clientId: 'image-test', projectId: null, objects: 'all', actions: ['read', 'draft_read', 'edit'] };
  const service = createApplicationService(c.repository as unknown as NoteRepository, c.store, () => grant);
  const mcp = createMcpSession(service, { markdownFormatting: true }); dispose.push(mcp.dispose);
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'images', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  let id = 2;
  const rpc = async (name: string, args: unknown) => { let result: unknown; await act(async () => { result = await mcp.handle({ jsonrpc: '2.0', id: id++, method: 'tools/call', params: { name, arguments: args } }); }); return result; };
  const session = c.store.getState().session!, snapshot = { projectId: null, noteId: c.note.id, sessionId: session.sessionId, expectedRevision: 1, localVersion: session.localVersion };
  expect(await rpc('markdown_images_v1', snapshot)).toMatchObject({ result: { structuredContent: { images: [{ resourceId: resource, imageFrom: source.indexOf(image) }] }, isError: false } });
  const args = { ...snapshot, operationId: crypto.randomUUID(), plan: { source, imageFrom: source.indexOf(image), action: { kind: 'set', presentation: { width: '50%', align: 'right' } } } };
  const result = await rpc('markdown_image_v1', args); expect(result).toMatchObject({ result: { structuredContent: { state: 'draft_applied' }, isError: false } });
  expect(c.text()).toMatchObject({ source: source.replace(image, `:image[${image}]{width="50%" align="right"}`) }); expect(undoDepth(c.editor.state)).toBe(1);
  expect(await rpc('markdown_image_v1', args)).toMatchObject({ result: { structuredContent: { state: 'draft_applied' } } }); expect(undoDepth(c.editor.state)).toBe(1);
  expect(await rpc('operations_get', { projectId: null, operationId: args.operationId })).toMatchObject({ result: { structuredContent: { state: 'draft_applied' } } });
  expect(await rpc('operations_retry', { projectId: null, operationId: args.operationId })).toMatchObject({ result: { structuredContent: { state: 'draft_applied' } } }); expect(undoDepth(c.editor.state)).toBe(1);
  expect(await rpc('markdown_image_v1', { ...args, operationId: crypto.randomUUID() })).toMatchObject({ result: { isError: true } });
  expect(await rpc('markdown_images_v1', snapshot)).toMatchObject({ result: { structuredContent: { images: [] }, isError: true } });
  grant = null;
  expect(await rpc('markdown_images_v1', { ...snapshot, localVersion: session.localVersion })).toMatchObject({ result: { structuredContent: { images: [] }, isError: true } });
  expect(await rpc('markdown_image_v1', { ...args, operationId: crypto.randomUUID(), localVersion: session.localVersion })).toMatchObject({ result: { isError: true } });
  act(() => undo(c.editor)); expect(c.text()).toMatchObject({ source });
  grant = { clientId: 'image-test', projectId: null, objects: 'all', actions: ['read', 'draft_read', 'edit'] };
  const controller = new AbortController(); controller.abort();
  const current = { ...snapshot, localVersion: session.localVersion };
  let cancelled: unknown;
  await act(async () => { cancelled = await runMarkdownImageTool(service.run, { ...args, ...current, operationId: crypto.randomUUID() }, controller.signal); });
  expect(cancelled).toMatchObject({ state: 'cancelled' }); expect(c.text()).toMatchObject({ source });
  expect(await runMarkdownImageQueryTool(service.run, current, controller.signal)).toMatchObject({ result: { state: 'cancelled' }, images: [] });
  const resetArgs = { ...args, ...current, operationId: crypto.randomUUID() };
  expect(await rpc('markdown_image_v1', resetArgs)).toMatchObject({ result: { isError: false } });
  const adjusted = c.text(); if (adjusted.format !== 'markdown') throw new Error('Expected Markdown');
  expect(await rpc('markdown_image_v1', { ...resetArgs, operationId: crypto.randomUUID(), localVersion: session.localVersion, plan: { ...args.plan, source: adjusted.source, action: { kind: 'reset' } } })).toMatchObject({ result: { isError: false } });
  expect(c.text()).toMatchObject({ source });
  expect(await rpc('markdown_image_v1', { ...resetArgs, operationId: crypto.randomUUID(), localVersion: session.localVersion, plan: { ...args.plan, action: { kind: 'delete' } } })).toMatchObject({ result: { isError: false } });
  expect(c.text()).toMatchObject({ source: source.replace(image, '') });
});
it('paginates image metadata after bounded real reads and discloses nothing if permission is revoked mid-read', async () => {
  const c = await show();
  const large = '前言 🧩 '.repeat(5000) + '\n\n' + Array.from({ length: 65 }, () => image).join('\n\n');
  act(() => c.editor.dispatch({ changes: { from: 0, to: c.editor.state.doc.length, insert: large } }));
  const session = c.store.getState().session!;
  let grant: Grant | null = { clientId: 'image-pagination', projectId: null, objects: 'all', actions: ['read', 'draft_read', 'edit'] };
  const service = createApplicationService(c.repository as unknown as NoteRepository, c.store, () => grant);
  const args = { projectId: null, noteId: session.noteId, sessionId: session.sessionId, expectedRevision: session.baseRevision, localVersion: session.localVersion };
  const first = await runMarkdownImageQueryTool(service.run, args);
  expect(first.images).toHaveLength(64); expect(first.nextSourceOffset).not.toBeNull();
  const second = await runMarkdownImageQueryTool(service.run, { ...args, sourceOffset: first.nextSourceOffset });
  expect(second.images).toHaveLength(1); expect(second.nextSourceOffset).toBeNull();
  expect(second.images[0]?.id).toBe(`${session.sessionId}:${session.localVersion}:${first.nextSourceOffset}`);
  expect(JSON.stringify(first)).not.toContain('前言');
  let pages = 0;
  const revoked = await runMarkdownImageQueryTool(async (name, input, signal) => { if (++pages === 2) grant = null; return service.run(name, input, signal); }, args);
  expect(revoked.images).toEqual([]); expect(revoked.result.error?.code).toBe('permission_denied'); expect(revoked.nextSourceOffset).toBeNull();
});

const button = (name: string) => screen.getByRole('button', { name });
async function replacementFixture(failure?: 'cancel' | 'prepare' | 'wrong-note') {
  const receipt = (request: ResourceRequest) => ({ id: request.id, noteId: failure === 'wrong-note' ? crypto.randomUUID() : request.noteId, image: true, name: request.file.name, assetId: crypto.randomUUID() });
  const files: ResourceFiles = {
    select: async () => failure === 'cancel' ? [] : [{ token: 'picked', name: 'image.png', size: 123 }],
    prepare: async (item, id) => {
      if (failure === 'prepare') throw new Error('合成导入错误');
      return { storageId: id, source: `mosaicmind-asset://${id}`, name: item.name, sha256: 'a'.repeat(64), mime: 'image/png', kind: 'image', size: item.size, dimensions: { width: 8, height: 4 } };
    },
    verify: async () => {}, inspect: async () => null, discard: async () => {},
  };
  const c = await show({ files, backend: { commitResource: async request => receipt(request), inspectResource: async () => null } });
  await act(async () => { fireEvent.click(button('替换图片')); });
  expect(c.text()).toMatchObject({ source });
  return c;
}
it('confirms a prepared replacement once, never inserts at the caret, and undoes with one step', async () => {
  const c = await replacementFixture();
  await act(async () => { fireEvent.click(button('确认准备资源')); });
  expect(c.text()).toMatchObject({ source });
  const tasks = c.store.getState().resourceTasks;
  const id = tasks.getState().items[0]!.id;
  await act(async () => { fireEvent.click(button('确认替换此处引用')); tasks.getState().insert(); });
  expect(c.text()).toMatchObject({ source: source.replace(resource, id) });
  expect(c.store.getState()).toMatchObject({ saveStatus: 'dirty', active: { revision: 1 } });
  expect(undoDepth(c.editor.state)).toBe(1);
  act(() => undo(c.editor)); expect(c.text()).toMatchObject({ source });
});
it.each(['cancel', 'prepare', 'wrong-note'] as const)('does not edit when replacement selection/import fails (%s)', async failure => {
  const c = await replacementFixture(failure);
  if (failure !== 'cancel') await act(async () => { fireEvent.click(button('确认准备资源')); });
  expect(screen.queryByRole('button', { name: '确认替换此处引用' })).not.toBeInTheDocument();
  expect(c.text()).toMatchObject({ source }); expect(undoDepth(c.editor.state)).toBe(0);
});
it.each(['changed', 'read-only', 'composition', 'closed-panel', 'switched-session'] as const)('does not retarget prepared bytes when the editor becomes %s', async problem => {
  const c = await replacementFixture();
  await act(async () => { fireEvent.click(button('确认准备资源')); });
  const tasks = c.store.getState().resourceTasks;
  fireEvent.click(button('返回编辑'));
  if (problem === 'changed') act(() => { expect(markdownEditor(c.store)!.patch([{ from: 1, to: 3, expected: '前言', insert: '改动' }])).toBe(true); });
  if (problem === 'read-only') c.rerender(c.component(true));
  if (problem === 'composition') fireEvent.compositionStart(c.editor.contentDOM);
  if (problem === 'closed-panel') fireEvent.click(button('关闭图片调整'));
  if (problem === 'switched-session') await act(async () => { await c.store.getState().closeNote(); await c.store.getState().openNote(c.note.id); });
  const unchanged = c.text();
  fireEvent.click(button('查看资源任务'));
  fireEvent.click(button('确认替换此处引用'));
  expect(tasks.getState().error).toMatch(/未修改正文|未替换图片|目标文档/);
  expect(c.text()).toEqual(unchanged);
});
