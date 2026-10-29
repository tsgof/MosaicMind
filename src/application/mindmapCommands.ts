import { MCP_FRAME_BYTES, toolFrameBytes } from './mcpFrame';
import type { SavedMapPage } from '../mindmap/repository';
import type { z } from 'zod';
import { requests, type ApplicationResult } from './contracts';
import { applyCommand, defaultStyle, newDocument, validateDocument, type Command } from '../mindmap/domain';
import type { MindmapWorkspace } from '../mindmap/workspace';
import { makeIntent, type Intent } from '../mindmap/repository';
import type { OperationRecord } from './operationRepository';

const preflight = <T>(work: () => T): T => { try { return work(); } catch { throw Error('invalid_arguments'); } };

function boundedPage(result: ApplicationResult, page: SavedMapPage, offset: number): ApplicationResult {
  const output: ApplicationResult = { ...result, data: { mapPage: page } };
  while (toolFrameBytes(output) > MCP_FRAME_BYTES && page.topics.length) {
    page.topics = page.topics.slice(0, -1); page.nextOffset = offset + page.topics.length;
  }
  if (toolFrameBytes(output) > MCP_FRAME_BYTES || page.nextOffset !== null && !page.topics.length) throw Error('budget_exceeded');
  return output;
}

export async function executeMindmap(name: keyof typeof requests, raw: unknown, context: {
  maps: MindmapWorkspace; base: ApplicationResult; record: OperationRecord | null;
  persist(intent: Intent): Promise<void>; permitted(): boolean; started(): void;
  canNavigate(): boolean; navigate(): void; objects: readonly string[] | 'all';
}): Promise<ApplicationResult> {
  const { maps, base } = context;
  if (name === 'mindmaps_list') {
    const a = requests.mindmaps_list.parse(raw);
    if (context.objects !== 'all') throw Error('permission_denied');
    if (a.offset > 0 && a.listVersion === undefined) throw Error('invalid_arguments');
    const page = await maps.repository.list(a.projectId, a.query, false, a.offset, false, a.listVersion);
    return { ...base, data: { items: page.items.map(t => ({ id: t.id, title: t.title, revision: t.revision })), ...(page.version === undefined ? {} : { mapListVersion: page.version }), nextMapOffset: page.more ? a.offset + page.items.length : null } };
  }
  if (name === 'mindmaps_create') {
    const a = requests.mindmaps_create.parse(raw);
    let intent: Intent;
    if (context.record?.recovery?.mapIntent) intent = await recoveredIntent(context.record);
    else {
      const d = newDocument(a.projectId);
      d.id = a.operationId; d.title = a.title; d.layout = a.layout;
      const roots = a.topics.filter(t => t.parentId === null);
      if (roots.length !== 1) throw Error('invalid_arguments');
      d.rootId = roots[0]!.id;
      d.topics = a.topics.map(t => ({ ...t, mapId: d.id, role: t.parentId === null ? 'main' : 'topic', side: 'auto', locked: false, x: 0, y: 0, style: defaultStyle() }));
      preflight(() => validateDocument(d));
      intent = await makeIntent({ kind: 'create', operationId: a.operationId, mapId: d.id, sessionId: crypto.randomUUID(), localVersion: 0, expectedRevision: 0, snapshot: validateDocument(d) });
      await context.persist(intent);
    }
    context.started();
    const receipt = await maps.createExternal(intent, context.permitted);
    if (!receipt) throw Error('unknown');
    return { ...base, object: { kind: 'mindmap', id: receipt.mapId }, revision: receipt.revision, state: 'committed', data: { mapReceipt: receipt } };
  }
  const a = raw as z.infer<typeof requests.mindmaps_state>;
  if (name === 'mindmaps_read') {
    const read = requests.mindmaps_read.parse(raw);
    if (read.source === 'saved' && !read.topicIds && !read.subtreeId && maps.repository.savedPage) {
      const page = await maps.repository.savedPage(a.mapId, a.projectId, read.expectedRevision, read.offset, read.limit, read.summary);
      if (!context.permitted()) throw Error('permission_denied');
      return boundedPage({ ...base, object: { kind: 'mindmap', id: a.mapId }, revision: read.expectedRevision }, page, read.offset);
    }
  }
  const record = await maps.repository.load(a.mapId);
  if (!record || record.deletedAt || record.document.projectId !== a.projectId) throw Error('not_visible');
  if (!context.permitted()) throw Error('permission_denied');
  const result: ApplicationResult = { ...base, object: { kind: 'mindmap', id: a.mapId }, revision: record.revision };
  if (name === 'mindmaps_open') {
    const open = requests.mindmaps_open.parse(raw);
    const current = maps.get();
    if (!context.canNavigate() || current && (current.composing || current.edit || current.phase !== 'saved')) throw Error('confirmation_required');
    if (open.topicId && !record.document.topics.some(t => t.id === open.topicId)) throw Error('invalid_arguments');
    await maps.open(a.mapId);
    if (maps.store.getState().activeId !== a.mapId) throw Error('app_unavailable');
    if (open.topicId) {
      maps.select([open.topicId]);
      const byId = new Map(record.document.topics.map(t => [t.id, t]));
      let parent = byId.get(open.topicId)?.parentId;
      while (parent) { maps.navigationFold(parent, false); parent = byId.get(parent)?.parentId; }
    }
    context.navigate();
  }
  const s = maps.get(a.mapId);
  if (s) Object.assign(result, { sessionId: s.sessionId, localVersion: s.version, revision: s.revision });
  if (name === 'mindmaps_state' || name === 'mindmaps_open') return { ...result, data: s ? { mapState: { phase: s.phase, savedVersion: Math.max(0, s.savedVersion), composing: s.composing, editing: !!s.edit } } : {} };
  if (name === 'mindmaps_read') {
    const read = requests.mindmaps_read.parse(raw);
    if (record.revision !== read.expectedRevision) throw Error('version_conflict');
    if (read.source === 'draft' && (!s || s.sessionId !== read.sessionId || s.version !== read.localVersion)) throw Error('version_conflict');
    const d = read.source === 'draft' ? maps.visible(a.mapId)! : record.document;
    const { topics, relationships, backgroundImage, ...header } = d;
    let selected = topics;
    if (read.subtreeId) {
      if (!selected.some(t => t.id === read.subtreeId)) throw Error('invalid_arguments');
      const ids = new Set([read.subtreeId]);
      const children = new Map<string, string[]>();
      for (const t of selected) if (t.parentId) children.set(t.parentId, [...children.get(t.parentId) ?? [], t.id]);
      const pending = [read.subtreeId]; for (let i = 0; i < pending.length; i++) for (const id of children.get(pending[i]!) ?? []) { ids.add(id); pending.push(id); }
      selected = selected.filter(t => ids.has(t.id));
    }
    if (read.topicIds) { const ids = new Set(read.topicIds); selected = selected.filter(t => ids.has(t.id)); if (selected.length !== ids.size) throw Error('invalid_arguments'); }
    if (read.offset > selected.length) throw Error('invalid_arguments');
    const end = Math.min(selected.length, read.offset + read.limit);
    return boundedPage({ ...result, revision: read.source === 'saved' ? record.revision : s!.revision }, { header, hasBackgroundImage: !!backgroundImage, topics: read.summary ? [] : selected.slice(read.offset, end), total: selected.length, nextOffset: read.summary ? null : end < selected.length ? end : null, relationshipsTotal: relationships.length, ...(read.summary ? { summaryOnly: true } : {}) }, read.offset);
  }
  if (name === 'mindmaps_save' && context.record?.recovery?.mapIntent) {
    const intent = await recoveredIntent(context.record);
    context.started();
    const receipt = await maps.saveExternal(intent, context.permitted);
    if (!receipt) throw Error('unknown');
    return { ...result, state: 'committed', revision: receipt.revision, data: { mapReceipt: receipt } };
  }
  const edit = name === 'mindmaps_edit' ? requests.mindmaps_edit.parse(raw) : requests.mindmaps_save.parse(raw);
  if (!s || s.sessionId !== edit.sessionId) throw Error('session_expired');
  if (s.composing) throw Error('ime_busy');
  if (s.version !== edit.localVersion || s.revision !== edit.expectedRevision || record.revision !== edit.expectedRevision) throw Error('version_conflict');
  if (s.edit || s.pending || maps.isSaving(a.mapId) || !['saved', 'dirty'].includes(s.phase)) throw Error('confirmation_required');
  if ('commands' in edit) {
    const commands: Command[] = [];
    let document = s.document;
    for (const c of requests.mindmaps_edit.parse(raw).commands) {
      if (c.type === 'add') {
        if (document.topics.some(t => t.id === c.id)) throw Error('invalid_arguments');
        const add: Command = { type: 'add', id: c.id, parentId: c.parentId };
        const text: Command = { type: 'topics', ids: [c.id], patch: { text: c.text, note: c.note } };
        commands.push(add, text); document = preflight(() => applyCommand(applyCommand(document, add), text));
      } else {
        const command: Command = c.type === 'topics' ? { type: c.type, ids: c.ids, patch: { ...(c.patch.text !== undefined ? { text: c.patch.text } : {}), ...(c.patch.note !== undefined ? { note: c.patch.note } : {}), ...(c.patch.collapsed !== undefined ? { collapsed: c.patch.collapsed } : {}) } } : c.type === 'document' ? { type: c.type, patch: { ...(c.patch.title !== undefined ? { title: c.patch.title } : {}), ...(c.patch.layout !== undefined ? { layout: c.patch.layout } : {}) } } : c;
        commands.push(command); document = preflight(() => applyCommand(document, command));
      }
    }
    preflight(() => validateDocument(document));
    if (!context.permitted()) throw Error('permission_denied');
    context.started();
    if (!maps.command({ type: 'batch', commands }, null, a.mapId)) throw Error('version_conflict');
    await maps.checkpoint(a.mapId);
    return { ...result, localVersion: maps.get(a.mapId)!.version, state: 'draft_applied', data: {} };
  }
  if (s.version === s.savedVersion) throw Error('invalid_arguments');
  const intent = await makeIntent({ kind: 'save', operationId: edit.operationId, mapId: a.mapId, sessionId: s.sessionId, localVersion: s.version, expectedRevision: s.revision, snapshot: s.document });
  await context.persist(intent);
  context.started();
  const receipt = await maps.saveExternal(intent, context.permitted);
  if (!receipt) throw Error('unknown');
  return { ...result, state: 'committed', revision: receipt.revision, data: { mapReceipt: receipt } };
}

export async function recoveredIntent(record: OperationRecord): Promise<Intent> {
  const stored = record.recovery?.mapIntent;
  if (!stored) throw Error('unknown');
  const request = JSON.parse(stored.request) as Intent['value'];
  validateDocument(request.snapshot);
  const rebuilt = await makeIntent(request);
  if (rebuilt.requestHash !== stored.requestHash || rebuilt.request !== stored.request || request.operationId !== record.operationId || request.mapId !== record.object?.id) throw Error('operation_mismatch');
  return rebuilt;
}
