import { z } from 'zod';
import type { WorkspaceStore } from '../state/workspace';
import type { Grant } from './service';
import type { MarkdownDerived } from '../editor/markdownDerived';
import { bookmarkSchema, navigationEntries, navigationHash, navigationSnapshotSchema, makeNavigationAnchor,
  resolveNavigationAnchor, type NavigationEntry, type NavigationSnapshot } from '../editor/quickNavigation';
import type { BookmarkMutation } from '../repositories/navigationRepository';

const guard = { snapshot: navigationSnapshotSchema };
const mutation = { ...guard, operationId: z.uuid() };
export const navigationInput = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('query'), offset: z.int().nonnegative().default(0), snapshot: navigationSnapshotSchema.optional() }),
  z.strictObject({ action: z.literal('locate'), ...guard, entryId: z.string().max(24) }),
  z.strictObject({ action: z.literal('create'), ...mutation, id: z.uuid(), entryId: z.string().max(24), label: z.string().max(200) }),
  z.strictObject({ action: z.literal('update'), ...mutation, id: z.uuid(), expectedVersion: z.int().positive(), label: z.string().max(200), entryId: z.string().max(24).optional() }),
  z.strictObject({ action: z.literal('delete'), ...mutation, id: z.uuid(), expectedVersion: z.int().positive() }),
]);
const entrySchema = z.strictObject({ id: z.string(), start: z.int(), end: z.int(), line: z.int(), column: z.int(), type: z.string(), text: z.string(), section: z.string() });
export const navigationOutput = z.strictObject({ version: z.literal(1), state: z.enum(['ok', 'located', 'committed', 'failed', 'cancelled', 'unknown']),
  receipt: bookmarkSchema.nullable(),
  operationId: z.uuid().nullable(), snapshot: navigationSnapshotSchema.nullable(), entries: z.array(entrySchema).max(48), nextOffset: z.int().nullable(),
  bookmarks: z.array(z.strictObject({ bookmark: bookmarkSchema.omit({ anchor: true }), entryId: z.string().nullable(), status: z.enum(['valid', 'invalid']) })).max(256),
  error: z.strictObject({ code: z.enum(['permission_denied', 'conflict', 'cancelled', 'unavailable', 'invalid_target', 'storage', 'idempotency_conflict', 'capacity']), message: z.string() }).nullable() });
export type NavigationResult = z.infer<typeof navigationOutput>;
type Context = { snapshot: NavigationSnapshot; source: string; entries: NavigationEntry[]; locate(entry: NavigationEntry): boolean };
const states = new WeakMap<WorkspaceStore, ReturnType<typeof createNavigationHandler>>();
export function navigationHandler(store: WorkspaceStore) {
  let handler = states.get(store);
  if (!handler) { handler = createNavigationHandler(store); states.set(store, handler); }
  return handler;
}
function createNavigationHandler(store: WorkspaceStore) {
  let context: Context | null = null;
  const listeners = new Set<() => void>();
  const pending = new Map<string, { raw: string; request: BookmarkMutation }>();
  const notify = () => listeners.forEach(listener => listener());
  const current = () => {
    const s = store.getState().session, c = context;
    return s && c && s.noteId === c.snapshot.noteId && s.sessionId === c.snapshot.sessionId && s.localVersion === c.snapshot.localVersion &&
      s.draft.content.format === 'markdown' && s.draft.content.source === c.source ? { ...c, snapshot: { ...c.snapshot, revision: s.baseRevision } } : null;
  };
  return {
    hasCurrentMapping: () => current() !== null,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    publish(derived: MarkdownDerived, locate: Context['locate']) {
      const s = store.getState().session;
      if (!s || s.draft.content.format !== 'markdown') return () => {};
      const source = s.draft.content.source;
      const sourceHash = navigationHash(source);
      if (derived.sourceHash !== sourceHash) return () => {};
      const next: Context = { source, entries: navigationEntries(derived), locate,
        snapshot: { noteId: s.noteId, sessionId: s.sessionId, localVersion: s.localVersion, revision: s.baseRevision, sourceHash } };
      context = next; notify();
      return () => { if (context === next) { context = null; notify(); } };
    },
    async run(input: unknown, authorize: () => Grant | null, signal?: AbortSignal): Promise<NavigationResult> {
      const a = navigationInput.parse(input), op = 'operationId' in a ? a.operationId : null;
      const fail = (code: NonNullable<NavigationResult['error']>['code'], message: string, unknown = false): NavigationResult => ({ version: 1,
        state: unknown ? 'unknown' : code === 'cancelled' ? 'cancelled' : 'failed', operationId: op, receipt: null, snapshot: null, entries: [], bookmarks: [], nextOffset: null, error: { code, message } });
      const g = authorize(), initial = current(), repository = store.getState().navigationRepository;
      const allowed = () => {
        const now = authorize(), s = store.getState(), project = s.session?.draft.projectId ?? null;
        return !!g && !!now && now.clientId === g.clientId && now.principalId === g.principalId && now.generation === g.generation &&
          now.projectId === project && (now.objects === 'all' || !!s.session && now.objects.includes(s.session.noteId)) &&
          now.actions.includes('read') && now.actions.includes('draft_read') && (a.action === 'query' || now.actions.includes('edit')) && !s.active?.deletedAt;
      };
      if (!allowed()) return fail('permission_denied', '需当前文档范围的 read、draft_read；定位及书签写入还需 edit。');
      if (signal?.aborted) return fail('cancelled', '操作已取消。');
      if (repository?.scope) {
        const scope = await repository.scope(store.getState().session!.noteId).catch(() => null);
        if (!allowed() || !scope || scope.deleted || scope.projectId !== g!.projectId) return fail('permission_denied', '文档已移动、删除或授权已变化。');
        if (scope.revision !== store.getState().session?.baseRevision) return fail('conflict', '已保存版本已变化，请先核对当前会话。');
      }
      if ('operationId' in a && repository && a.snapshot.noteId === store.getState().session?.noteId) {
        try {
          const receipt = await repository.receipt(a.snapshot.noteId, a.operationId, g!.principalId ?? g!.clientId, JSON.stringify(a));
          if (!allowed()) return fail('permission_denied', '授权已撤销。');
          if (receipt) { pending.delete(a.operationId); notify(); return { version: 1, state: 'committed', operationId: a.operationId, receipt, snapshot: current()?.snapshot ?? null, entries: [], bookmarks: [], nextOffset: null, error: null }; }
        } catch (error) {
          if (String(error).includes('idempotency_conflict')) return fail('idempotency_conflict', '原操作身份不匹配，请核对原参数。');
          return fail('storage', '原回执读取未核实，请重试原操作。', true);
        }
      }
      if (!initial) return fail('unavailable', '当前 Markdown 导航正在更新或编辑器未挂载。');
      const matches = () => { const c = current(); return c && c.source === initial.source && c.snapshot.sessionId === initial.snapshot.sessionId &&
        c.snapshot.localVersion === initial.snapshot.localVersion && (!a.snapshot || JSON.stringify(c.snapshot) === JSON.stringify(a.snapshot)); };
      if (!matches()) return fail('conflict', '快照已过期，请重新查询。');
      if (signal?.aborted) return fail('cancelled', '操作已取消。');
      if (a.action === 'locate') {
        const entry = initial.entries.find(e => e.id === a.entryId);
        if (!entry || !initial.locate(entry)) return fail('invalid_target', '定位未执行：目标过期、不可见或正在组合输入。');
        return { version: 1, state: 'located', operationId: null, receipt: null, snapshot: initial.snapshot, entries: [entry], bookmarks: [], nextOffset: null, error: null };
      }
      if (!repository) return fail('unavailable', '书签存储不可用。');
      try {
        let records = await repository.list(initial.snapshot.noteId);
        let receipt: z.infer<typeof bookmarkSchema> | null = null;
        if (!allowed()) return fail('permission_denied', '授权已撤销。');
        if (signal?.aborted) return fail('cancelled', '提交前已取消。');
        if (!matches()) return fail('conflict', '正文已变化，请重新查询。');
        if (a.action !== 'query') {
          const principal = g!.principalId ?? g!.clientId, raw = JSON.stringify({ principal, args: a });
          const prior = pending.get(a.operationId);
          if (prior && prior.raw !== raw) return fail('idempotency_conflict', '同一操作 ID 的参数不能变化。');
          let request = prior?.request;
          if (!request) {
            if (pending.size >= 256) return fail('capacity', '本窗口操作记录已满。');
            const old = records.find(b => b.id === a.id);
            if (a.action === 'create' ? !!old || records.length >= 256 : !old || old.version !== a.expectedVersion) return fail('conflict', '书签版本已变化或已达 256 条上限。');
            const entry = 'entryId' in a && a.entryId !== undefined ? initial.entries.find(e => e.id === a.entryId) : null;
            if ('entryId' in a && a.entryId !== undefined && !entry) return fail('invalid_target', '目标已失效。');
            let anchor = old?.anchor;
            if (entry) {
              try { anchor = makeNavigationAnchor(initial.source, entry, initial.snapshot); }
              catch { return fail('invalid_target', '段落超过 8192 UTF-16 单元或位置不可用，请选择较短段落。'); }
            }
            request = { operationId: a.operationId, principal, intent: JSON.stringify(a), noteId: initial.snapshot.noteId,
              projectId: g!.projectId, expectedRevision: initial.snapshot.revision, expectedVersion: old?.version ?? 0,
              bookmark: bookmarkSchema.parse({ id: a.id, noteId: initial.snapshot.noteId, label: 'label' in a ? a.label : old?.label,
                version: (old?.version ?? 0) + 1, deleted: a.action === 'delete',
                anchor }) };
            pending.set(a.operationId, { raw, request });
          }
          receipt = await repository.mutate(request); pending.delete(a.operationId); notify();
          if (!allowed()) return fail('permission_denied', '授权已撤销；请核对原操作。');
          records = await repository.list(initial.snapshot.noteId);
        }
        if (!allowed()) return fail('permission_denied', '授权已撤销。');
        if (!matches()) return fail('conflict', '快照已变化；已提交的书签仍保留，请重新查询。');
        const offset = a.action === 'query' ? a.offset : 0;
        return navigationOutput.parse({ version: 1, state: a.action === 'query' ? 'ok' : 'committed', operationId: op, receipt, snapshot: initial.snapshot,
          entries: initial.entries.slice(offset, offset + 48), nextOffset: initial.entries.length > offset + 48 ? offset + 48 : null,
          bookmarks: records.map(bookmark => { const target = resolveNavigationAnchor(initial.source, initial.entries, bookmark.anchor, initial.snapshot.sourceHash);
            const summary = { id: bookmark.id, noteId: bookmark.noteId, label: bookmark.label, version: bookmark.version, deleted: bookmark.deleted };
            return { bookmark: summary, entryId: target?.id ?? null, status: target ? 'valid' : 'invalid' }; }), error: null });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes('idempotency_conflict')) return fail('idempotency_conflict', '同一操作 ID 已被其他请求使用。');
        if (message.includes('conflict') || message.includes('note_unavailable')) return fail('conflict', '文档或书签版本冲突，请重新查询。');
        if (message.includes('capacity')) return fail('capacity', '书签存储记录已达容量上限。');
        return fail('storage', `书签结果未核实，请重试原操作：${message}`, a.action !== 'query');
      }
    },
  };
}
export const trustedNavigationGrant = (store: WorkspaceStore): Grant => ({ clientId: 'local-ui', principalId: 'local-ui', generation: 'local-ui',
  projectId: store.getState().session?.draft.projectId ?? null, objects: store.getState().session ? [store.getState().session!.noteId] : [], actions: ['read', 'draft_read', 'edit'] });
