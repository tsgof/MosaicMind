// @vitest-environment jsdom

import { contentPlainText } from './services/prepareNote';
import '@testing-library/jest-dom/vitest';
import { cleanup,fireEvent,screen } from '@testing-library/react';
import { afterEach,beforeAll,vi } from 'vitest';
import { type Note,type NoteDraft,type NoteSummary,type NoteView } from './domain/notes';
import type { NoteRepository } from './repositories/noteRepository';
import type { ExplorerRepository } from './repositories/explorerRepository';
import { analyzeMarkdown } from './services/markdownPipeline';
import type * as MarkdownSettingsModule from './editor/markdownSettings';
import { MemoryOrganization } from './test/memoryOrganization';

vi.mock('./services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: () => ({
  analyze: async (request: { noteId: string; localVersion: number; source: string }) => ({ ...request, analysis: analyzeMarkdown(request.source) }),
  dispose: () => undefined,
}) }));

vi.mock('./editor/markdownSettings', async importOriginal => {
  const module = await importOriginal<typeof MarkdownSettingsModule>();
  return { ...module, markdownSettings: module.createMarkdownSettings(async () => ({ get: async () => null, set: async () => undefined })) };
});

export class UiRepository extends MemoryOrganization implements NoteRepository {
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

export const explorerStub = () => ({ listKnowledgeForSource: vi.fn().mockResolvedValue({ entities: [], relations: [], evidence: [] }), listEntities: vi.fn().mockResolvedValue({ items: [], nextCursor: null }), listNeighborhood: vi.fn().mockResolvedValue({ entities: [], relations: [], evidence: [], nextCursor: null, nextRelationCursor: null }) }) as unknown as ExplorerRepository;

export async function menuCommand(label: string, group?: string) {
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
