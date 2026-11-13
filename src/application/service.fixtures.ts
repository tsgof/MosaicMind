import { afterEach,vi } from 'vitest';

import { MemoryOperations } from '../test/memoryOperations';

import { MemoryOrganization } from '../test/memoryOrganization';

import { type Note,type NoteDraft,RepositoryError } from '../domain/notes';

import { markdownContent } from '../domain/noteContent';

import type { SaveIntent } from '../domain/draftRecovery';

import { createWorkspaceStore } from '../state/workspace';

import { createApplicationService,type Grant } from './service';




import { analyzeMarkdown } from '../services/markdownPipeline';




vi.mock('../services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: () => ({
  analyze: async (request: { source: string; noteId: string; localVersion: number }) => ({ ...request, analysis: analyzeMarkdown(request.source) }),
  dispose() {},
}) }));

export class Repository extends MemoryOrganization {
  operations = new MemoryOperations();
  records = new Map<string, Note>();
  receipts = new Map<string, { request: string; note: Note }>();
  loseReceipt = false;
  async list() { return [...this.records.values()]; }
  async get(id: string) { const n = await this.find(id); if (!n) throw Error('not found'); return n; }
  async create(draft: NoteDraft, operationId = crypto.randomUUID()) {
    const previous = this.records.get(operationId); if (previous) return previous;
    const now = new Date().toISOString();
    const n: Note = { ...draft, id: operationId, plainText: '', excerpt: '', revision: 1, createdAt: now, updatedAt: now, deletedAt: null };
    this.records.set(n.id, structuredClone(n)); return n;
  }
  async save(id: string, draft: NoteDraft, revision: number, operationId = crypto.randomUUID()) {
    const request = JSON.stringify({ id, draft, revision }), prior = this.receipts.get(operationId);
    if (prior) { if (prior.request !== request) throw Error('mismatch'); return prior.note; }
    const old = await this.get(id);
    if (old.revision !== revision) throw new RepositoryError('conflict', 'conflict');
    const note = { ...old, ...structuredClone(draft), revision: revision + 1 };
    this.records.set(id, note); this.receipts.set(operationId, { request, note });
    if (this.loseReceipt) { this.loseReceipt = false; throw Error('lost response'); }
    return note;
  }
  override async inspectSave(r: SaveIntent) {
    const receipt = this.receipts.get(r.operationId);
    return receipt?.request === JSON.stringify({ id: r.id, draft: r.draft, revision: r.revision }) ? receipt.note : null;
  }
  async setDeleted(id: string) { return this.get(id); }
}

export const dispose: (() => void)[] = [];

afterEach(() => dispose.splice(0).forEach(f => f()));

export async function setup() {
  const repository = new Repository(), store = createWorkspaceStore(repository, 60000);
  dispose.push(() => store.getState().dispose());
  let grant: Grant | null = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all', actions: ['read', 'draft_read', 'navigate', 'create', 'edit', 'save'] };
  const service = createApplicationService(repository, store, () => grant);
  const note = await repository.create({ projectId: null, title: 'synthetic', content: markdownContent('A🧩\r\né  \r\n```x\r\nraw\r\n```\r\n') });
  await store.getState().openNote(note.id);
  const session = store.getState().session!;
  return { repository, store, service, note, session, grant: (g: Grant | null) => { grant = g; },
    args: () => ({ projectId: null, noteId: note.id, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision, operationId: crypto.randomUUID() }) };
}
