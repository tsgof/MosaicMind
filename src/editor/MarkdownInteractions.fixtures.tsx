// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act,cleanup,fireEvent,render,screen } from '@testing-library/react';
import { afterEach,beforeAll,expect,vi } from 'vitest';
import { EditorView } from '@codemirror/view';
import { createWorkspaceStore } from '../state/workspace';
import { type Note,type NoteDraft } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import { markdownContent } from '../domain/noteContent';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { MarkdownSourceEditor } from './MarkdownSourceEditor';
import { createMarkdownSettings } from './markdownSettings';
import { MemoryNavigationRepository } from '../repositories/navigationRepository';
import { resourceReference } from '../domain/resourceReferences';
import type { ResourceReceipt } from '../domain/documentResources';
import type { MemoryDrafts } from '../test/memoryDrafts';

vi.mock('../services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: () => ({
  analyze: async (request: { noteId: string; localVersion: number; source: string }) => ({ ...request, analysis: analyzeMarkdown(request.source) }), dispose: () => undefined,
}) }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function(){this.setAttribute('open','');};
  HTMLDialogElement.prototype.close = function(){this.removeAttribute('open');};
  const rect = new DOMRect(0, 0, 100, 20);
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ 0: rect, length: 1, item: () => rect }) });
});

export const disposals: (() => void)[] = [];

afterEach(() => { cleanup(); disposals.splice(0).forEach(dispose => dispose()); });

export async function show(source: string, drafts?: MemoryDrafts, noteId?: string) {
  const content = { ...markdownContent(source), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } };
  const note: Note = { id: noteId ?? (drafts ? crypto.randomUUID() : 'one'), title: 'metadata', content, plainText: source, excerpt: '', revision: 1, createdAt: '', updatedAt: '', deletedAt: null };
  const save = vi.fn(async (_id: string, draft: NoteDraft, revision: number) => ({ ...note, ...draft, revision: revision + 1 }));
  const store = createWorkspaceStore({ navigation: new MemoryNavigationRepository(), get: async () => note, listPage: async () => ({ items: [], nextCursor: null }), getOrganization: async () => ({ folderId: null, favorite: false }), save } as unknown as NoteRepository, 60000, undefined, undefined, undefined, drafts ? { port: drafts } : undefined);
  await store.getState().openNote(note.id); disposals.push(() => store.getState().dispose());
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => undefined }));
  const ui = render(<MarkdownSourceEditor store={store} settings={settings} disabled={false} />);
  const body = screen.getByRole('textbox', { name: '笔记正文' }), editor = EditorView.findFromDOM(body)!;
  return { store, settings, body, editor, save, content, ...ui };
}

export function find(body: HTMLElement, replace = false) { fireEvent.keyDown(body, { key: replace ? 'h' : 'f', code: replace ? 'KeyH' : 'KeyF', ctrlKey: true }); }

export function readyResource(store: ReturnType<typeof createWorkspaceStore>) {
  const id = crypto.randomUUID();
  const receipt: ResourceReceipt = { id, noteId: 'one', assetId: crypto.randomUUID(), name: '中文 🧩 [a] &.png', image: true };
  store.getState().resourceTasks.setState({ phase: 'results', target: { noteId: 'one', projectId: null, title: 'metadata', sessionId: store.getState().session!.sessionId }, items: [{ id, token: id, name: receipt.name, size: 12, bytes: 12, status: '就绪', receipt }] });
  return resourceReference(receipt);
}

export async function compatible(source: string, drafts?: MemoryDrafts) {
  const context = await show(source, drafts);
  await act(async () => { await context.settings.getState().load(); await context.settings.getState().change({ inputMode: 'compatible' }); });
  const input = screen.getByRole<HTMLTextAreaElement>('textbox', { name: '笔记正文' });
  expect(input.tagName).toBe('TEXTAREA');
  return { ...context, input };
}
