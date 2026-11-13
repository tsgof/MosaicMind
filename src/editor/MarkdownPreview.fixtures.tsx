// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup,render } from '@testing-library/react';
import { afterEach,vi } from 'vitest';
import { analyzeMarkdown,type MarkdownParseRequest,type MarkdownParseResult } from '../services/markdownPipeline';
import { createMarkdownAnalyzer } from '../services/markdownPreviewClient';
import { MarkdownPreviewContent } from './MarkdownPreview';
import { createWorkspaceStore } from '../state/workspace';
import type { NoteRepository } from '../repositories/noteRepository';
import type { Note,NoteDraft } from '../domain/notes';
import { markdownContent } from '../domain/noteContent';

vi.mock('../services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: vi.fn() }));

afterEach(() => { cleanup(); vi.resetAllMocks(); });

export function show(source: string, openLink = vi.fn().mockResolvedValue(undefined)) {
  const analysis = analyzeMarkdown(source);
  return { ...render(<MarkdownPreviewContent analysis={analysis} openLink={openLink} />), analysis, openLink };
}

export async function workspace(source = '# initial', id = 'note-one') {
  const content = markdownContent(source);
  const note: Note = { id, title: 'test', content, plainText: source, excerpt: source, revision: 1, createdAt: '', updatedAt: '', deletedAt: null };
  const save = vi.fn(async (_id: string, draft: NoteDraft, revision: number) => ({ ...note, ...draft, revision: revision + 1 }));
  const repository = { get: async () => note, listPage: async () => ({ items: [], nextCursor: null }), getOrganization: async () => ({ folderId: null, favorite: false }), save } as unknown as NoteRepository;
  const store = createWorkspaceStore(repository, 20);
  await store.getState().openNote(note.id);
  return { store, save };
}

export function deferredAnalyzer() {
  const requests: { request: MarkdownParseRequest; resolve: (result: MarkdownParseResult) => void; reject: (error: Error) => void; isCurrent?: (() => boolean) | undefined }[] = [];
  vi.mocked(createMarkdownAnalyzer).mockReturnValue({
    analyze: (request, isCurrent) => new Promise((resolve, reject) => { requests.push({ request, resolve, reject, isCurrent }); }), dispose: vi.fn(),
  });
  const resolve = (index: number) => { const entry = requests[index]!; entry.resolve({ ...entry.request, analysis: analyzeMarkdown(entry.request.source) }); };
  return { requests, resolve };
}
