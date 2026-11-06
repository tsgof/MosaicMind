// @vitest-environment jsdom
import { richTextFixture } from './test/fixtures/noteFidelity';
import { contentPlainText } from './services/prepareNote';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDocumentBackup } from './services/documentBackup';
import { MindmapWorkspace } from './mindmap/workspace';
import { newDocument } from './mindmap/domain';
import type { MindmapRepository } from './mindmap/repository';
import type { BackupSummary, DocumentBackupPort } from './domain/documentBackup';
import { App } from './App';
import { type Note, type NoteDraft, type NoteSummary, type NoteView } from './domain/notes';
import type { NoteRepository } from './repositories/noteRepository';
import { createWorkspaceStore } from './state/workspace';
import { EditorView } from '@codemirror/view';
import { undoDepth, isolateHistory } from '@codemirror/commands';
import { markdownSources } from './test/fixtures/noteFidelity';
import type { ExplorerRepository } from './repositories/explorerRepository';
import { analyzeMarkdown } from './services/markdownPipeline';
import type * as MarkdownSettingsModule from './editor/markdownSettings';
import { MemoryOrganization } from './test/memoryOrganization';
import { createViewWorkspaceStore } from './state/viewWorkspace';
import { markdownContent } from './domain/noteContent';
import { RepositoryError } from './domain/notes';
import type { MarkdownFilePort } from './services/markdownImport';

vi.mock('./services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: () => ({
  analyze: async (request: { noteId: string; localVersion: number; source: string }) => ({ ...request, analysis: analyzeMarkdown(request.source) }),
  dispose: () => undefined,
}) }));
vi.mock('./editor/markdownSettings', async importOriginal => {
  const module = await importOriginal<typeof MarkdownSettingsModule>();
  return { ...module, markdownSettings: module.createMarkdownSettings(async () => ({ get: async () => null, set: async () => undefined })) };
});

class UiRepository extends MemoryOrganization implements NoteRepository {
  readonly records = new Map<string, Note>();
  async list(query: string, view: NoteView): Promise<NoteSummary[]> {
    return [...this.records.values()].filter(note => (view === 'notes' ? !note.deletedAt : !!note.deletedAt)
      && `${note.title} ${note.plainText}`.includes(query));
  }
  async get(id: string): Promise<Note> { return structuredClone(this.records.get(id)!); }
  async create(draft: NoteDraft): Promise<Note> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const note = { ...draft, plainText: contentPlainText(draft.content), id, excerpt: contentPlainText(draft.content), createdAt: now, updatedAt: now, deletedAt: null, revision: 1 };
    this.records.set(id, note);
    return this.get(id);
  }
  async save(id: string, draft: NoteDraft, expectedRevision: number): Promise<Note> {
    const note = await this.get(id);
    if (note.revision !== expectedRevision) throw new Error('Revision conflict');
    this.records.set(id, { ...note, ...draft, plainText: contentPlainText(draft.content), excerpt: contentPlainText(draft.content), revision: expectedRevision + 1 });
    return this.get(id);
  }
  async setDeleted(id: string, deleted: boolean, expectedRevision: number): Promise<Note> {
    const note = await this.get(id);
    if (note.revision !== expectedRevision) throw new Error('Revision conflict');
    this.records.set(id, { ...note, deletedAt: deleted ? new Date().toISOString() : null, revision: expectedRevision + 1 });
    return this.get(id);
  }
}

const explorerStub = () => ({ listKnowledgeForSource: vi.fn().mockResolvedValue({ entities: [], relations: [], evidence: [] }), listEntities: vi.fn().mockResolvedValue({ items: [], nextCursor: null }), listNeighborhood: vi.fn().mockResolvedValue({ entities: [], relations: [], evidence: [], nextCursor: null, nextRelationCursor: null }) }) as unknown as ExplorerRepository;
async function menuCommand(label: string, group?: string) {
  fireEvent.click(screen.getByRole('button', { name: '文件' }));
  if (group) fireEvent.click(screen.getByRole('menuitem', { name: group }));
  fireEvent.click(screen.getByRole('menuitem', { name: label }));
}
beforeAll(() => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) });
  // jsdom lacks native dialog methods; native focus trapping is verified in WebView2.
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  const rect = new DOMRect(0, 0, 100, 20);
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => document.querySelector('.prose-editor') });
  Object.defineProperty(window, 'scrollBy', { configurable: true, value: () => undefined });
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ 0: rect, length: 1, item: (index: number) => index === 0 ? rect : null }) });
});
afterEach(() => { cleanup(); localStorage.clear(); });

describe('desktop workspace UI', () => {
  it('opens multi-format Markdown export from the current-document menu', async () => {
    const store = createWorkspaceStore(new UiRepository(), 60000);
    await store.getState().createNote();
    render(<App store={store}/>);

    await menuCommand('转换为其他格式…', '导出当前文档');
    const dialog = screen.getByRole('dialog', { name: '导出 Markdown 文档' });
    expect(dialog).toBeVisible();
    const format = within(dialog).getByRole('combobox', { name: '转换格式' });
    expect(within(format).getAllByRole('option')).toHaveLength(12);
    await userEvent.selectOptions(format, 'docx');
    expect(format).toHaveValue('docx');
    await userEvent.selectOptions(format, 'epub');
    expect(format).toHaveValue('epub');
    expect(within(dialog).getByRole('button', { name: '转换并导出' })).toBeDisabled();
    store.getState().dispose();
  });

  it('opens an existing document by Ctrl+O, preserves focus on cancellation and closes without deletion', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    const second = await repository.create({ title: '选择目标', content: markdownContent('目标正文') });
    await store.getState().setProjectId(null); await store.getState().createNote();
    render(<App store={store}/>);
    const body = screen.getByRole('textbox', { name: '笔记正文' }), editor = EditorView.findFromDOM(body)!;
    act(() => editor.dispatch({ changes: { from: 0, insert: '保留草稿' }, selection: { anchor: 2 } }));
    const session = store.getState().session, depth = undoDepth(editor.state), user = userEvent.setup();
    body.focus(); await user.keyboard('{Control>}o{/Control}');
    expect(screen.getByRole('dialog', { name: '打开工作区文档' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '取消' }));
    expect(body).toHaveFocus(); expect(store.getState().session).toBe(session); expect(undoDepth(editor.state)).toBe(depth);
    await user.keyboard('{Control>}o{/Control}');
    await user.click(await screen.findByRole('button', { name: /选择目标/ }));
    await waitFor(() => expect(store.getState().active?.id).toBe(second.id));
    expect(repository.records.size).toBe(2);
    screen.getByRole('textbox', { name: '笔记正文' }).focus(); await user.keyboard('{Control>}w{/Control}');
    await waitFor(() => expect(store.getState().active).toBeNull()); expect(repository.records.size).toBe(2);
    store.getState().dispose();
  });

  it('uses menu keyboard navigation and leaves hidden documents unavailable in knowledge views', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote();
    const explorer = explorerStub(); render(<App store={store} explorer={explorer} viewStore={createViewWorkspaceStore(explorer)}/>);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '文件' }));
    expect(screen.getByRole('menuitem', { name: '新建文档' })).toHaveFocus();
    const recent = screen.getByRole('menuitem', { name: '最近打开' }); recent.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('menu', { name: '最近打开' })).toBeVisible();
    await waitFor(() => expect(screen.getByRole('menu', { name: '最近打开' })).toContainElement(document.activeElement as HTMLElement));
    await user.keyboard('{Escape}'); expect(recent).toHaveFocus();
    expect(screen.queryByRole('menu', { name: '最近打开' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}'); expect(screen.getByRole('button', { name: '文件' })).toHaveFocus();
    await user.click(screen.getByRole('tab', { name: '知识图谱' }));
    await user.click(screen.getByRole('button', { name: '文件' }));
    expect(screen.getByRole('menuitem', { name: '保存当前文档' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: '重命名…' })).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}'); store.getState().dispose();
  });

  it('creates an explicit lossy Markdown copy while leaving the legacy session and draft untouched', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    const legacy = await repository.create({ title: '旧文档', content: richTextFixture('原始文字') });
    await store.getState().setProjectId(null); await store.getState().openNote(legacy.id);
    render(<App store={store}/>); await screen.findByRole('textbox', { name: '笔记正文' });
    const session = store.getState().session, draft = store.getState().draft;
    await menuCommand('新建 Markdown 副本…');
    const dialog = screen.getByRole('dialog', { name: '新建 Markdown 副本' });
    expect(within(dialog).getByRole('button', { name: '确认创建副本' })).toBeDisabled();
    const user = userEvent.setup();
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('button', { name: '确认创建副本' }));
    await waitFor(() => expect(store.getState().copyTask?.note?.content.format).toBe('markdown'));
    expect(store.getState().session).toBe(session); expect(store.getState().draft).toBe(draft);
    expect((await repository.get(legacy.id)).content.format).toBe('tiptap'); expect(repository.records.size).toBe(2);
    store.getState().dispose();
  });

  it('blocks Enter and global commands during simulated rename composition, then saves only on confirmation', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote(); render(<App store={store}/>);
    await menuCommand('重命名…');
    const input = screen.getByRole('textbox', { name: '新文档名称' });
    fireEvent.compositionStart(input); fireEvent.change(input, { target: { value: '中文名称' } });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, isComposing: true }); fireEvent.submit(input.closest('form')!);
    expect(store.getState().draft?.title).toBe(''); expect(repository.records.size).toBe(1);
    fireEvent.keyDown(input, { key: 'n', ctrlKey: true }); expect(repository.records.size).toBe(1);
    fireEvent.compositionEnd(input);
    await userEvent.click(screen.getByRole('button', { name: '保存名称' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(store.getState().active?.title).toBe('中文名称'); store.getState().dispose();
  });
  it.each([false, true])('protects the legacy draft during simulated composition after switching legacy documents=%s', async switched => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    const legacy = await repository.create({ title: '旧文档候选输入', content: richTextFixture('起始') });
    const previous = switched ? await repository.create({ title: '上一份旧文档', content: richTextFixture('上一份') }) : legacy;
    await store.getState().openNote(previous.id); render(<App store={store}/>);
    await screen.findByRole('textbox', { name: '笔记正文' });
    if (switched) await act(async () => store.getState().openNote(legacy.id));
    const body = await screen.findByRole('textbox', { name: '笔记正文' });
    fireEvent.compositionStart(body);
    act(() => store.getState().edit({ ...store.getState().draft!, content: richTextFixture('尚在候选输入') }));
    expect(store.getState().session?.composing).toBe(true);
    expect(await store.getState().save(true)).toBe(false);
    expect(store.getState().captureCopy()).toBeNull();
    await act(async () => store.getState().closeNote());
    expect(store.getState().active?.id).toBe(legacy.id);
    expect((await repository.get(legacy.id)).content).toEqual(legacy.content);
    fireEvent.compositionEnd(body);
    await waitFor(() => expect(store.getState().session?.composing).toBe(false));
    await act(async () => { expect(await store.getState().save(true)).toBe(true); });
    expect((await repository.get(legacy.id)).content).toEqual(richTextFixture('尚在候选输入'));
    store.getState().dispose();
  });
  it.each(['dirty', 'saving', 'failure', 'conflict'])('T7 imports via UI while current body is %s, keeping the actual CM instance, draft, selection, scroll and history', async phase => {
    const repository = new UiRepository();
    const files: MarkdownFilePort = { pick: vi.fn(async () => [{ token: 'one', name: '中文 🧩.md', label: '1 · 中文 🧩.md', size: 60 }]), read: vi.fn(async () => '\uFEFF# 导入\r\n\t保留 🧩  \r\n'), release: vi.fn(async () => undefined) };
    const store = createWorkspaceStore(repository, 60000, files); await store.getState().setProjectId(null); await store.getState().createNote();
    render(<App store={store} />);
    const editor = EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))!;
    act(() => editor.dispatch({ changes: { from: 0, insert: '未保存 🧩\n'.repeat(60) }, selection: { anchor: 3, head: 7 } }));
    editor.scrollDOM.scrollTop = 40;
    const session = store.getState().session, draft = store.getState().draft, selection = editor.state.selection, depth = undoDepth(editor.state), scroll = editor.scrollDOM.scrollTop;
    let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
    const originalSave = repository.save.bind(repository);
    const save = vi.spyOn(repository, 'save').mockImplementation(async (...args) => {
      if (phase === 'saving') await gate;
      if (phase === 'failure' || phase === 'conflict') throw new RepositoryError(phase === 'failure' ? 'storage' : 'conflict', '测试保存受阻');
      return originalSave(...args);
    });
    let saving: Promise<boolean> | null = null;
    if (phase !== 'dirty') await act(async () => { saving = store.getState().save(); if (phase !== 'saving') await saving; });
    const payload = save.mock.calls[0] ? structuredClone(save.mock.calls[0]) : null;
    await menuCommand('Markdown 文档…', '从磁盘导入');
    await screen.findByRole('dialog', { name: '导入 Markdown 文档' });
    expect(screen.getByText(/目标已固定/)).toHaveTextContent('未归属内容');
    fireEvent.click(screen.getByRole('button', { name: '确认导入' }));
    await screen.findByRole('button', { name: '打开导入文档 1 · 中文 🧩.md' });
    expect(store.getState().session).toBe(session); expect(store.getState().draft).toBe(draft);
    expect(EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))).toBe(editor);
    expect(editor.state.selection).toBe(selection); expect(undoDepth(editor.state)).toBe(depth); expect(editor.scrollDOM.scrollTop).toBe(scroll);
    const item = store.getState().markdownImport.getState().items[0]!;
    expect((await repository.get(item.documentId!)).content).toEqual({ format: 'markdown', schemaVersion: 1, source: '# 导入\r\n\t保留 🧩  \r\n', textFormat: { encoding: 'utf-8', bom: true, eol: 'crlf' } });
    if (phase === 'saving') {
      fireEvent.click(screen.getByRole('button', { name: '打开导入文档 1 · 中文 🧩.md' }));
      expect(store.getState().session).toBe(session);
      release(); await act(async () => { await saving; });
      await waitFor(() => expect(store.getState().active?.id).toBe(item.documentId));
    }
    if (phase === 'failure' || phase === 'conflict') {
      fireEvent.click(screen.getByRole('button', { name: '打开导入文档 1 · 中文 🧩.md' }));
      await screen.findByText(/打开结果失败/); expect(store.getState().session).toBe(session); expect(store.getState().draft).toBe(draft);
      if (phase === 'failure') expect(save.mock.calls.at(-1)).toEqual(payload);
    } else if (phase !== 'saving') {
      fireEvent.click(screen.getByRole('button', { name: '打开导入文档 1 · 中文 🧩.md' }));
      await waitFor(() => expect(store.getState().active?.id).toBe(item.documentId));
    }
    store.getState().dispose();
  });

  it('T7 native selection cancellation leaves the current draft and UI untouched; material import remains a separate working entry', async () => {
    const repository = new UiRepository();
    const files: MarkdownFilePort = { pick: async () => [], read: vi.fn(), release: async () => undefined };
    const store = createWorkspaceStore(repository, 60000, files); await store.getState().setProjectId(null); await store.getState().createNote();
    render(<App store={store} library={{ listAssets: vi.fn().mockResolvedValue([]) } as never} />); const draft = store.getState().draft;
    await menuCommand('Markdown 文档…', '从磁盘导入'); await waitFor(() => expect(store.getState().markdownImport.getState().phase).toBe('idle'));
    expect(store.getState().draft).toBe(draft); expect(repository.records.size).toBe(1); expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!, clicked = vi.spyOn(input, 'click');
    await menuCommand('素材…', '从磁盘导入'); expect(clicked).toHaveBeenCalledOnce(); store.getState().dispose();
  });
  it('T6 retains the same editor, draft, selection and history through pagination and organization filters', async () => {
    const repository = new UiRepository();
    for (let i = 0; i < 35; i++) await repository.create({ title: '文档 ' + i, content: markdownContent('已保存 🧩') });
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().setProjectId(null);
    const note = store.getState().notes[0]!;
    await store.getState().openNote(note.id);
    const knowledge = vi.fn().mockResolvedValue({ entities: [], relations: [], evidence: [] });
    render(<App store={store} explorer={{ listKnowledgeForSource: knowledge } as unknown as ExplorerRepository} />);
    const editor = EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))!;
    const list = vi.spyOn(repository, 'listPage');
    act(() => editor.dispatch({ changes: { from: editor.state.doc.length, insert: ' 未保存独有词' }, selection: { anchor: 2, head: 5 }, annotations: isolateHistory.of('full') }));
    const draft = store.getState().draft, selection = editor.state.selection, depth = undoDepth(editor.state);
    expect(list).not.toHaveBeenCalled();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '加载更多笔记' }));
    await screen.findByText('已到末页 · 本次已加载 35 条');
    await user.click(screen.getByRole('button', { name: '新建文件夹' }));
    await user.type(screen.getByRole('textbox', { name: '文件夹名称' }), '写作');
    await user.click(screen.getByRole('button', { name: '保存文件夹' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const folderId = store.getState().folders[0]!.id;
    await menuCommand('移动到文件夹…');
    await user.selectOptions(screen.getByRole('combobox', { name: '当前文档文件夹' }), folderId);
    await user.click(screen.getByRole('button', { name: '收藏文档' }));
    await user.click(screen.getByRole('button', { name: '完成' }));
    await user.click(screen.getByRole('checkbox', { name: '仅收藏' }));
    await user.type(screen.getByRole('textbox', { name: '搜索笔记' }), '未保存独有词');
    await screen.findByText('没有符合条件的笔记。');
    expect(screen.getByText(/搜索已保存的标题/)).toBeVisible();
    expect(EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))).toBe(editor);
    expect(editor.state.selection).toBe(selection);
    expect(undoDepth(editor.state)).toBe(depth);
    expect(store.getState().draft).toBe(draft);
    expect(knowledge).toHaveBeenCalledOnce();
    expect(store.getState().active!.revision).toBe(1);
    store.getState().dispose();
  });

  it('T6 shows a localized broken record separately from a failed query and supports retry', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository);
    const good = await repository.create({ title: '正常笔记', content: markdownContent('good') });
    await store.getState().setProjectId(null);
    store.setState({ notes: [{ ...good, format: 'unknown', issue: '记录损坏；原始数据已保留。' }] });
    render(<App store={store} />);
    expect(screen.getByText(/记录损坏/)).toBeVisible();
    expect(screen.getByText('记录 ID：' + good.id)).toBeVisible();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '重试打开记录' }));
    await screen.findByRole('textbox', { name: '笔记正文' });
    vi.spyOn(repository, 'listPage').mockRejectedValueOnce(new Error('sensitive body'));
    await act(() => store.getState().refresh());
    expect(screen.getByText(/笔记列表查询失败/)).toBeVisible();
    expect(screen.queryByText('sensitive body')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '重试列表' }));
    await screen.findByRole('button', { name: '正常笔记' });
    store.getState().dispose();
  });

  it('T6 isolates Ctrl+K from input fields, folder dialogs and simulated composition', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository);
    await store.getState().setProjectId(null); await store.getState().createNote();
    render(<App store={store} />);
    const title = screen.getByRole('textbox', { name: '笔记标题' });
    title.focus(); fireEvent.keyDown(title, { key: 'k', ctrlKey: true }); expect(title).toHaveFocus();
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    body.focus(); fireEvent.keyDown(body, { key: 'k', ctrlKey: true, isComposing: true }); expect(body).toHaveFocus();
    fireEvent.compositionStart(body); fireEvent.keyDown(body, { key: 'k', ctrlKey: true }); expect(body).toHaveFocus(); fireEvent.compositionEnd(body);
    await userEvent.click(screen.getByRole('button', { name: '新建文件夹' }));
    const name = screen.getByRole('textbox', { name: '文件夹名称' });
    fireEvent.keyDown(name, { key: 'k', ctrlKey: true }); expect(name).toHaveFocus();
    store.getState().dispose();
  });
  it('retains editor instance, exact source/metadata, selection and undo through preview updates, modes and receipts', async () => {
    const repository = new UiRepository();
    const content = { format: 'markdown' as const, schemaVersion: 1 as const, source: markdownSources[5], textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } };
    const note = await repository.create({ title: 'metadata title', content });
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().openNote(note.id);
    const knowledge = vi.fn().mockResolvedValue({ entities: [], relations: [], evidence: [] });
    render(<App store={store} explorer={{ listKnowledgeForSource: knowledge } as unknown as ExplorerRepository} />);
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    const editor = EditorView.findFromDOM(body)!;
    act(() => editor.dispatch({ changes: { from: editor.state.doc.length, insert: '\n\n## 实时预览\n' }, selection: { anchor: 4, head: 8 }, annotations: isolateHistory.of('full') }));
    const expected = { ...content, source: content.source + '\r\n\r\n## 实时预览\r\n' };
    expect(store.getState().draft?.content).toEqual(expected);
    const selection = editor.state.selection;
    const depth = undoDepth(editor.state);
    await screen.findByRole('heading', { name: '实时预览' });
    for (const mode of ['阅读预览', '源码', '分栏', '即时编辑', '阅读预览', '源码']) {
      await act(async () => screen.getByRole('button', { name: mode }).click());
      expect(EditorView.findFromDOM(body)).toBe(editor);
      expect(editor.state.selection.eq(selection)).toBe(true);
      expect(undoDepth(editor.state)).toBe(depth);
      expect(store.getState().draft?.content).toEqual(expected);
    }
    await act(async () => { await store.getState().save(); });
    expect((await repository.get(note.id)).content).toEqual(expected);
    expect(EditorView.findFromDOM(body)).toBe(editor);
    expect(editor.state.selection.eq(selection)).toBe(true);
    expect(undoDepth(editor.state)).toBe(depth);
    expect(knowledge).toHaveBeenCalledTimes(1);
    await act(async () => screen.getByRole('button', { name: '撤销编辑' }).click());
    expect(store.getState().draft?.content).toEqual(content);
    await act(async () => screen.getByRole('button', { name: '重做编辑' }).click());
    expect(store.getState().draft?.content).toEqual(expected);
    store.getState().dispose();
  });
  it.each(['dirty', 'error', 'saving'] as const)('retains real CodeMirror source, selection and undo across graph views while %s', async status => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote();
    const knowledge = vi.fn().mockResolvedValue({ entities: [], relations: [], evidence: [] });
    const explorer = { listKnowledgeForSource: knowledge } as unknown as ExplorerRepository;
    render(<App store={store} explorer={explorer} viewStore={createViewWorkspaceStore(explorer)} />);
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    const editor = EditorView.findFromDOM(body)!;
    expect(editor).toBeTruthy();
    act(() => editor.dispatch({ changes: { from: 0, insert: markdownSources[0] }, selection: { anchor: 4 } }));
    let release!: () => void;
    let pending: Promise<boolean> | undefined;
    if (status === 'error') {
      vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk failure'));
      await act(async () => { await store.getState().save(); });
    }
    if (status === 'saving') {
      const original = repository.save.bind(repository);
      vi.spyOn(repository, 'save').mockImplementationOnce(async (...args) => { await new Promise<void>(resolve => { release = resolve; }); return original(...args); });
      await act(async () => { pending = store.getState().save(); await Promise.resolve(); });
    }
    const history = undoDepth(editor.state);
    await user.click(screen.getByRole('tab', { name: '知识图谱' }));
    await user.click(screen.getByRole('tab', { name: '文档' }));
    expect(screen.getByRole('textbox', { name: '笔记正文' })).toBe(body);
    expect(editor.state.doc.toString()).toBe(markdownSources[0]);
    expect(editor.state.selection.main.anchor).toBe(4);
    expect(undoDepth(editor.state)).toBe(history);
    act(() => editor.dispatch({ changes: { from: editor.state.doc.length, insert: '后续输入' }, annotations: isolateHistory.of('full') }));
    if (pending) await act(async () => { release(); await pending; });
    await act(async () => { await store.getState().save(); });
    expect((await repository.get(store.getState().active!.id)).content).toMatchObject({ format: 'markdown', source: markdownSources[0] + '后续输入' });
    expect(EditorView.findFromDOM(body)).toBe(editor);
    expect(knowledge).toHaveBeenCalledTimes(1);
    expect(undoDepth(editor.state)).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: '撤销编辑' }));
    expect(store.getState().draft?.content).toMatchObject({ source: markdownSources[0] });
    await user.click(screen.getByRole('button', { name: '重做编辑' }));
    expect(store.getState().draft?.content).toMatchObject({ source: markdownSources[0] + '后续输入' });
    store.getState().dispose();
  });
  it.each(['dirty', 'error', 'saving'] as const)('restores the visible draft after a graph round trip while %s', async status => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository, 60000);
    const legacy = await repository.create({ title: '', content: richTextFixture() });
    await store.getState().openNote(legacy.id);
    const source = '未保存中文 🧩 正文';
    let release!: () => void;
    if (status === 'error') vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk failure'));
    if (status === 'saving') {
      const original = repository.save.bind(repository);
      vi.spyOn(repository, 'save').mockImplementationOnce(async (...args) => {
        await new Promise<void>(resolve => { release = resolve; });
        return original(...args);
      });
    }
    const explorer = explorerStub();
    render(<App store={store} explorer={explorer} viewStore={createViewWorkspaceStore(explorer)} />);
    const initialBody = await screen.findByRole('textbox', { name: '笔记正文' });
    await user.click(initialBody);
    await user.keyboard(source);
    let pending: Promise<boolean> | undefined;
    if (status === 'error') await act(async () => { await store.getState().save(); });
    if (status === 'saving') await act(async () => { pending = store.getState().save(); await Promise.resolve(); });
    await user.click(screen.getByRole('tab', { name: '知识图谱' }));
    await user.click(screen.getByRole('tab', { name: '文档' }));
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    expect(body.textContent).toBe(source);
    await user.click(body);
    const range = document.createRange();
    range.selectNodeContents(body);
    range.collapse(false);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    await user.keyboard('后续');
    const visible = body.textContent;
    expect(visible?.replace('后续', '')).toBe(source);
    if (pending) await act(async () => { release(); await pending; });
    await act(async () => { await store.getState().save(); });
    expect((await repository.get(store.getState().active!.id)).plainText).toBe(visible);
    store.getState().dispose();
  });
  it('manages navigation and real settings, exposing no simulated synchronization', async () => {
    const user = userEvent.setup(), repository = new UiRepository(), store = createWorkspaceStore(repository);
    render(<App store={store} />);
    expect(screen.getByRole('tab', { name: '知识图谱' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '隐藏导航' }));
    expect(screen.getByRole('button', { name: '显示导航' })).toHaveAttribute('aria-expanded', 'false');
    await user.click(screen.getByRole('button', { name: '隐藏检视器' }));
    expect(screen.queryByLabelText('当前内容检视器')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '显示检视器' }));
    expect(screen.getByLabelText('当前内容检视器')).toBeVisible();
    expect(screen.queryByRole('button', { name: '已同步' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '设置' }));
    expect(screen.getByRole('dialog', { name: '工作台设置' })).toBeVisible();
    store.getState().dispose();
  });

  it.each([false, true])('T12 create/preflight/confirm preserve real CodeMirror, dirty source, undo and recoveryHold=%s without saving', async hold => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    await store.getState().setProjectId(null); await store.getState().createNote();
    const summary: BackupSummary = { id: crypto.randomUUID(), phase: 'checking', format: 'v3', mindmaps: 2, mindmapHistory: 6, backgrounds: 8, createdAt: new Date().toISOString(), notes: 1, history: 1, resources: 0, trash: 0, bytes: 0, records: 0, external: 0, legacy: false, packageHash: 'a'.repeat(64), mapping: {}, result: null };
    const port: DocumentBackupPort = { begin: vi.fn(async id => ({...summary,id})), record:vi.fn(),check:vi.fn(),finish:vi.fn(async id=>({...summary,id})),confirm:vi.fn(async id=>({id,phase:'restored',result:{committed:true}})),inspect:vi.fn(async()=>[]),cancel:vi.fn(),release:vi.fn() };
    const backups = createDocumentBackup(port); render(<App store={store} backups={backups}/>);
    const body=screen.getByRole('textbox',{name:'笔记正文'}),editor=EditorView.findFromDOM(body)!;
    act(()=>editor.dispatch({changes:{from:0,insert:'\ufeff未提交 e\u0301 🧩  \n'},selection:{anchor:2,head:5},annotations:isolateHistory.of('full')}));
    const session=store.getState().session!,draft=store.getState().draft,selection=editor.state.selection,depth=undoDepth(editor.state);
    act(()=>{session.recoveryHold=hold;store.setState({recoveryHold:hold});});
    const save=vi.spyOn(store.getState(),'save'), committed=structuredClone([...repository.records.values()]);
    const user=userEvent.setup();await menuCommand('本地备份与恢复…');
    await user.click(screen.getByRole('button',{name:'创建本地备份'}));await screen.findByText(/已提交范围备份成功/);
    expect(screen.getByText(/2 份导图/)).toHaveTextContent('导图历史 6 条');
    expect(screen.getByText(/不包含笔记或导图未提交草稿/)).toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'结束本次结果'}));
    await user.click(screen.getByRole('button',{name:'选择备份并预检'}));await screen.findByText(/完整性预检通过/);
    await user.click(screen.getByRole('button',{name:'确认恢复为副本'}));await waitFor(()=>expect(backups.getState().phase).toBe('restored'));
    await user.click(screen.getByRole('button',{name:'返回编辑'}));
    expect(save).not.toHaveBeenCalled();expect([...repository.records.values()]).toEqual(committed);
    expect(store.getState().session).toBe(session);expect(store.getState().draft).toBe(draft);expect(store.getState().recoveryHold).toBe(hold);expect(session.recoveryHold).toBe(hold);
    expect(EditorView.findFromDOM(body)).toBe(editor);expect(editor.state.selection).toBe(selection);expect(undoDepth(editor.state)).toBe(depth);
    store.getState().dispose();
  });

  it('refreshes a background restore without opening its panel or replacing protected map drafts', async () => {
    const document = newDocument(null);
    const repository: MindmapRepository = {
      versions: async () => ({ mapId: "", currentRevision: 0, items: [] }), version: async () => { throw Error("not found"); },
      list: vi.fn(async () => ({ items: [], more: false })),
      load: vi.fn(async () => ({ document, revision: 1, deletedAt: null, createdAt: '2026-10-27T00:00:00.000Z', updatedAt: '2026-10-27T00:00:00.000Z' })),
      commit: vi.fn(), receipt: vi.fn(), checkpoint: vi.fn(), checkpoints: vi.fn(async () => []), clearCheckpoint: vi.fn(), view: vi.fn(async () => null), clearRecent: vi.fn(),
    };
    const maps = new MindmapWorkspace(repository);
    await maps.open(document.id);
    const session = maps.get()!;
    const protectedSession = { ...session, phase: 'recoveryHold' as const, edit: { topicId: document.rootId, text: '未提交中文草稿' }, history: [structuredClone(document)] };
    maps.store.setState({ activeId: null, sessions: { [document.id]: protectedSession } });
    const noteStore = createWorkspaceStore(new UiRepository());
    const port: DocumentBackupPort = { begin: vi.fn(), record: vi.fn(), check: vi.fn(), finish: vi.fn(), confirm: vi.fn(), inspect: vi.fn(async () => []), cancel: vi.fn(), release: vi.fn() };
    const backups = createDocumentBackup(port);
    render(<App store={noteStore} mindmaps={maps} backups={backups} />);
    const refresh = vi.spyOn(noteStore.getState(), 'refresh'), version = maps.store.getState().listVersion;
    const id = crypto.randomUUID();
    act(() => backups.setState({ id, phase: 'restored', restores: [{ id, phase: 'restored', result: { committed: true } }] }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(maps.store.getState().listVersion).toBe(version + 1);
    expect(maps.store.getState().sessions[document.id]).toBe(protectedSession);
    expect(repository.commit).not.toHaveBeenCalled();
    act(() => backups.setState({ error: null }));
    expect(refresh).toHaveBeenCalledTimes(1);
    maps.dispose();
  });

  it('validates a backup before confirmation, suppresses shortcuts and restores only after consent', async () => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository);
    const summary: BackupSummary = { id: crypto.randomUUID(), phase: 'checking', format: 'v2', mindmaps: 0, mindmapHistory: 0, backgrounds: 0, createdAt: new Date().toISOString(), notes: 0, history: 0, resources: 0, trash: 0, bytes: 0, records: 0, external: 0, legacy: false, packageHash: 'a'.repeat(64), mapping: {}, result: null };
    const port: DocumentBackupPort = { begin: vi.fn().mockImplementation(async (id: string) => ({ ...summary, id })), record: vi.fn(), check: vi.fn(), finish: vi.fn(), confirm: vi.fn().mockImplementation(async (id: string) => ({ id, phase: 'restored', result: { committed: true, notes: 0 } })), inspect: vi.fn().mockResolvedValue([]), cancel: vi.fn(), release: vi.fn() };
    const backups = createDocumentBackup(port);
    const save = vi.spyOn(store.getState(), 'save');
    render(<App store={store} backups={backups} />);
    await menuCommand('本地备份与恢复…');
    await user.keyboard('{Control>}n{/Control}');
    expect(repository.records.size).toBe(0);
    await user.click(screen.getByRole('button', { name: '选择备份并预检' }));
    await screen.findByText(/完整性预检通过/);
    expect(port.confirm).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '确认恢复为副本' }));
    await waitFor(() => expect(backups.getState().phase).toBe('restored'));
    expect(port.confirm).toHaveBeenCalledWith(backups.getState().id);
    expect(save).not.toHaveBeenCalled();
    store.getState().dispose();
  });
  it('locks deletion to the displayed note and suppresses shortcuts until cancellation or confirmation', async () => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote();
    const target = store.getState().active!.id;
    render(<App store={store} />);
    await user.type(screen.getByRole('textbox', { name: '笔记标题' }), '删除目标');
    const trigger = screen.getByRole('button', { name: '移到回收站' });
    await user.click(trigger);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/删除目标/)).toBeVisible();
    expect(within(dialog).getByRole('button', { name: '取消' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(within(dialog).getByRole('button', { name: '移到回收站' })).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole('button', { name: '取消' })).toHaveFocus();
    await user.keyboard('{Control>}nks{/Control}');
    expect(store.getState().active?.id).toBe(target);
    expect(repository.records.size).toBe(1);
    expect(within(dialog).getByRole('button', { name: '取消' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '移到回收站' }));
    await waitFor(() => expect(repository.records.get(target)?.deletedAt).not.toBeNull());
    expect(repository.records.get(target)?.title).toBe('删除目标');
    store.getState().dispose();
  });
  it('creates a real note, edits its title, searches it and switches theme by keyboard', async () => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository, 10);
    await store.getState().initialize();
    render(<App store={store} />);

    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    await user.keyboard('{Control>}n{/Control}');
    const title = await screen.findByRole('textbox', { name: '笔记标题' });
    await user.type(title, '星港世界观');
    await waitFor(() => expect([...repository.records.values()][0]?.title).toBe('星港世界观'));
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    await user.click(body);
    await user.type(body, '角色艾琳');
    await waitFor(() => expect([...repository.records.values()][0]?.plainText).toBe('角色艾琳'));
    await user.keyboard('{Control>}k{/Control}');
    await waitFor(() => expect(screen.getByRole('textbox', { name: '搜索笔记' })).toHaveFocus());
    await user.type(screen.getByRole('textbox', { name: '搜索笔记' }), '世界观');
    await screen.findByRole('button', { name: /星港世界观/ });
    await user.click(screen.getByRole('button', { name: '切换深色主题' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('mosaicmind-theme')).toBe('dark');
    expect(store.getState().draft?.content).toMatchObject({ format: 'markdown', source: '角色艾琳' });
    store.getState().dispose();
  });
});
