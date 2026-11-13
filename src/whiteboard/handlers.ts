import { z } from 'zod';
import { elementEntries, validateWhiteboard, type BoardElement, type WhiteboardDocument } from './domain';
import type { WhiteboardWorkspace } from './workspace';
import type { BoardRecord } from './repository';

const elementSchema = z.record(z.string(), z.unknown());
export const boardCommandSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('rename'), title: z.string().trim().min(1).max(200) }),
  z.strictObject({ kind: z.literal('add'), parentId: z.string().max(128).nullable().default(null), element: elementSchema }),
  z.strictObject({ kind: z.literal('update'), elementId: z.string().max(128), properties: elementSchema }),
  z.strictObject({ kind: z.literal('remove'), elementId: z.string().max(128) }),
  z.strictObject({ kind: z.literal('theme'), themeColorMode: z.enum(['default', 'colorful', 'soft', 'retro', 'dark', 'starry']) }),
]);
export type BoardCommand = z.infer<typeof boardCommandSchema>;
export interface BoardBinding { documentId: string; sessionId: string; localVersion: number; expectedRevision: number }
export function planBoardCommands(document: WhiteboardDocument, commands: BoardCommand[]) {
  if (!commands.length || commands.length > 128) throw Error('budget_exceeded: 每批 1–128 动作');
  const next = structuredClone(document);
  function locate(list: BoardElement[], id: string): { list: BoardElement[]; index: number } | null {
    for (const [index, e] of list.entries()) { if (e.id === id) return { list, index }; const found = e.children && locate(e.children, id); if (found) return found; } return null;
  }
  for (const command of commands) {
    const c = boardCommandSchema.parse(command);
    if (c.kind === 'rename') { next.title = c.title; continue; }
    if (c.kind === 'theme') { next.theme = { themeColorMode: c.themeColorMode }; continue; }
    if (c.kind === 'add') {
      const element = structuredClone(c.element) as BoardElement;
      if (c.parentId) { const parent = locate(next.elements, c.parentId); if (!parent) throw Error('not_found: parent'); (parent.list[parent.index]!.children ??= []).push(element); }
      else next.elements.push(element);
    } else {
      const found = locate(next.elements, c.elementId); if (!found) throw Error('not_found: element');
      const element = found.list[found.index]!;
      if (c.kind === 'update') {
        if ('id' in c.properties || 'children' in c.properties) throw Error('invalid_arguments: 使用结构动作保持 ID 和子树');
        found.list[found.index] = { ...element, ...c.properties } as BoardElement;
      } else {
        const removed = new Set(elementEntries([element]).map(e => e.id)); found.list.splice(found.index, 1);
        // Removing a shape and all its connected lines is one atomic gesture.
        const prune = (list: BoardElement[]) => { for (let n = list.length - 1; n >= 0; n--) {
          const e = list[n]!; const linked = ['source', 'target'].some(k => { const v = e[k]; return v && typeof v === 'object' && !Array.isArray(v) && typeof v.boundId === 'string' && removed.has(v.boundId); });
          if (linked) list.splice(n, 1); else if (e.children) prune(e.children);
        } }; prune(next.elements);
      }
    }
  }
  return validateWhiteboard(next);
}
export class WhiteboardHandlers {
  constructor(readonly workspace: WhiteboardWorkspace) {}
  binding(documentId: string): BoardBinding {
    const s = this.workspace.get(documentId); if (!s) throw Error('not_open');
    return { documentId, sessionId: s.sessionId, localVersion: s.localVersion, expectedRevision: s.revision };
  }
  assertBinding(binding: BoardBinding, active = true) {
    const s = this.workspace.get(binding.documentId);
    if (!s || s.sessionId !== binding.sessionId || s.localVersion !== binding.localVersion || s.revision !== binding.expectedRevision || active && (!this.workspace.visible || this.workspace.store.getState().activeId !== binding.documentId)) throw Error('stale_snapshot');
    if (s.composing) throw Error('composition_active'); return s;
  }
  edit(binding: BoardBinding, commands: BoardCommand[], operationId: string = crypto.randomUUID()) {
    const s = this.assertBinding(binding), next = planBoardCommands(s.document, commands);
    this.workspace.change(binding.documentId, next, operationId); return this.state(binding.documentId);
  }
  titleInput(documentId: string, title: string) {
    const s = this.workspace.get(documentId); if (!s || this.workspace.store.getState().activeId !== documentId || !this.workspace.visible) throw Error('stale_snapshot');
    this.workspace.change(documentId, planBoardCommands(s.document, [{ kind: 'rename', title }]), 'title-input', true);
  }
  state(documentId: string) {
    const s = this.workspace.get(documentId); if (!s) return null;
    return { ...this.binding(documentId), title: s.document.title, phase: s.phase, deletedAt: s.deletedAt, readonly: s.readonly, composing: s.composing, elementCount: elementEntries(s.document.elements).length, undo: s.history.length, redo: s.future.length, pendingOperationId: s.pending?.value.operationId ?? null };
  }
  async read(documentId: string, source: 'saved' | 'draft', offset: number, limit: number, binding?: BoardBinding) {
    let record: BoardRecord | null;
    if (source === 'draft') { if (!binding) throw Error('stale_snapshot'); const s = this.assertBinding(binding, false); record = { document: s.document, revision: s.revision, deletedAt: s.deletedAt }; }
    else record = await this.workspace.repository.load(documentId);
    if (!record) throw Error('not_found');
    const all = elementEntries(record.document.elements); const page = [];
    for (const element of all.slice(offset, offset + Math.min(128, limit))) {
      const { children, ...rest } = element; const item = { ...rest, childIds: children?.map(e => e.id) ?? [] };
      if (JSON.stringify([...page, item]).length > 120000) { if (!page.length) throw Error('budget_exceeded: 元素太大，请用摘要'); break; } page.push(item);
    }
    return { documentId, revision: record.revision, title: record.document.title, deletedAt: record.deletedAt, theme: record.document.theme, total: all.length, elements: page, nextOffset: offset + page.length < all.length ? offset + page.length : null };
  }
}
