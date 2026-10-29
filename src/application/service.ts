import { publishSourceExport } from './sourceExport';
import { executeMindmap, recoveredIntent } from './mindmapCommands';
import type { MindmapWorkspace } from '../mindmap/workspace';
import type { OperationRecord } from './operationRepository';
import { RepositoryError } from '../domain/notes';
import { markdownContent } from '../domain/noteContent';
import type { SaveIntent } from '../domain/draftRecovery';
import { documentCopySchema, type DocumentCopy } from '../domain/documentFiles';
import type { NoteRepository } from '../repositories/noteRepository';
import type { WorkspaceStore } from '../state/workspace';
import { markdownEditor } from './editorPort';
import { sourceBoundary, validateSourcePatches } from './markdownPatch';
import { framedHash } from '../services/historyHash';
import { actions, commandRegistry, requests, resultSchema, type Action, type ApplicationResult, type CommandName } from './contracts';

/** Created by the trusted local connection manager, never deserialized from a tool call. */
export interface Grant {
  clientId: string;
  /** Chosen only in trusted UI; never inferred from clientInfo/PID. */
  principalId?: string;
  generation?: string;
  projectId: string | null;
  objects: readonly string[] | 'all';
  actions: readonly Action[];
  mindmaps?: { objects: readonly string[] | 'all'; actions: readonly Action[] };
}
interface Runtime { tail: Promise<void>; queued: number; controls: Map<string, { controller: AbortController; started: boolean; principal: string; projectId: string | null; noteId: string | null }> }
const runtimes = new WeakMap<WorkspaceStore, Runtime>();
export function createApplicationService(repository: NoteRepository, store: WorkspaceStore, authorize: () => Grant | null, maps?: MindmapWorkspace, navigate?: (kind: 'note' | 'mindmap') => void) {
  const runtime = runtimes.get(store) ?? { tail: Promise.resolve(), queued: 0, controls: new Map() };
  runtimes.set(store, runtime);
  const ledger = repository.operations;
  const principal = () => authorize()?.principalId ?? authorize()?.clientId;
  const confirmations = new Map<string, { request: DocumentCopy; expires: number; sessionId: string; localVersion: number; originHash: string; grant: Grant; result: ApplicationResult }>();
  const originHash = () => {
    const s = store.getState().session;
    return s ? framedHash('mosaicmind.confirmation.origin.v1', s.draft.title, JSON.stringify(s.draft.content), s.draft.projectId ?? '') : '';
  };
  const exportApprovals = new Map<string, Grant>();
  const exportPreviews = new Map<string, { title: string; object: NonNullable<ApplicationResult['object']>; revision: number; preview: string }>();
  const rememberExport = (r: OperationRecord) => {
    const snapshot = r.recovery?.exportSnapshot;
    if (!snapshot || !r.object) return;
    const a = requests.documents_export_source.parse(r.recovery?.args);
    const title = snapshot.kind === 'note' ? snapshot.title : requests.mindmaps_create.shape.title.parse((snapshot.document as { title: unknown }).title);
    const preview = snapshot.kind === 'note' ? snapshot.source.slice(0, 4096) : JSON.stringify(snapshot.document).slice(0, 4096);
    exportApprovals.set(r.operationId, authorize()!);
    exportPreviews.set(r.operationId, { title, object: r.object, revision: a.expectedRevision, preview });
  };
  const exportRuns = new Set<string>();
  const saves = new Map<string, SaveIntent>();
  const mapAllowed = (projectId: string | null, action: Action, mapId?: string) => {
    const g = authorize(); return !!g && g.projectId === projectId && !!g.mindmaps?.actions.includes(action) &&
      (!mapId || g.mindmaps.objects === 'all' || g.mindmaps.objects.includes(mapId));
  };
  const visible = (r: OperationRecord, action: Action = 'read'): boolean => !(r.command === 'documents_export_source' && !(r.object?.kind === 'mindmap' ? mapAllowed(r.projectId, 'export', r.object.id) : allowed(r.projectId, 'export', r.noteId ?? undefined))) && (r.object?.kind === 'mindmap' ? r.principalId === principal() && mapAllowed(r.projectId, action, r.object.id) : r.principalId === principal() && allowed(r.projectId, action, r.noteId ?? undefined) &&
    (!r.result?.noteId || allowed(r.projectId, action, r.result.noteId)));
  const mapMetadata = async (mapId: string) => {
    if (maps?.repository.metadata) return maps.repository.metadata(mapId);
    const r = await maps?.repository.load(mapId);
    return r ? { projectId: r.document.projectId, deletedAt: r.deletedAt, revision: r.revision } : null;
  };
  const currentScope = async (r: OperationRecord) => {
    if (r.object?.kind === 'mindmap') {
      const m = await mapMetadata(r.object.id);
      return m ? !m.deletedAt && m.projectId === r.projectId : r.command === 'mindmaps_create' && r.result?.state !== 'committed';
    }
    for (const objectId of new Set([r.noteId, r.result?.noteId].filter((v): v is string => !!v))) {
      const current = await repository.find(objectId);
      if (current && (current.deletedAt || (current.projectId ?? null) !== r.projectId)) return false;
      if (!current && (r.command !== 'notes_create' || r.result?.state === 'committed')) return false;
    }
    return true;
  };
  const allowed = (projectId: string | null, action: Action, noteId?: string) => {
    const grant = authorize();
    return !!grant && grant.projectId === projectId && grant.actions.includes(action) &&
      (!noteId || grant.objects === 'all' || grant.objects.includes(noteId));
  };
  const run = (name: string, raw: unknown, signal?: AbortSignal): Promise<ApplicationResult> => {
    const correlationId = crypto.randomUUID();
    const base: ApplicationResult = { version: 1, correlationId, operationId: null, state: 'queried', noteId: null,
      sessionId: null, localVersion: null, revision: null, data: {}, error: null };
    const fail = (code: NonNullable<ApplicationResult['error']>['code'], next: NonNullable<ApplicationResult['error']>['next'], message: string): ApplicationResult =>
      resultSchema.parse({ ...base, state: code === 'version_conflict' ? 'conflict' : code === 'unknown' ? 'unknown' : code === 'confirmation_required' ? 'awaiting_user' : 'failed',
        error: { code, next, message, retryable: ['retry', 'query_operation', 'finish_composition', 'read_state'].includes(next) } });
    const key = name as CommandName;
    if (!Object.hasOwn(requests, name)) return Promise.resolve(fail('invalid_arguments', 'correct_arguments', '未知应用命令'));
    // No validation details, object lookup or current state are disclosed to an unauthorised connection.
    if (!authorize()) return Promise.resolve(fail('permission_denied', 'authorize', '请在应用中授权此连接'));
    const parsed = requests[key].safeParse(raw);
    if (!parsed.success) return Promise.resolve(fail('invalid_arguments', 'correct_arguments', '参数不符合严格命令 schema'));
    const args = parsed.data;
    if (key === 'scope_get') {
      const grant = authorize()!;
      return (async () => {
        const profile = await ledger?.profile(grant.principalId ?? grant.clientId);
        if (authorize() !== grant) return fail('permission_denied', 'authorize', '授权已变化');
        if (signal?.aborted) return { ...base, state: 'cancelled' as const };
      return resultSchema.parse({ ...base, data: { scope: { principalId: grant.principalId ?? grant.clientId, ...(profile ? { profile: { label: profile.label, createdAt: profile.createdAt, lastUsedAt: profile.lastUsedAt } } : {}), projectId: grant.projectId, objects: grant.objects === 'all' ? 'all' : [...grant.objects], actions: [...grant.actions], ...(grant.mindmaps ? { mindmaps: { objects: grant.mindmaps.objects === 'all' ? 'all' : [...grant.mindmaps.objects], actions: [...grant.mindmaps.actions] } } : {}) } } });
      })().catch(() => fail('app_unavailable', 'retry', '主体显示信息未能读取；未披露其他主体'));
    }
    if (!('projectId' in args)) return Promise.resolve(fail('invalid_arguments', 'correct_arguments', '缺少项目范围'));
    const exportArgs = key === 'documents_export_source' ? requests.documents_export_source.parse(raw) : null;
    const noteId = 'noteId' in args ? args.noteId : exportArgs?.object.kind === 'note' ? exportArgs.object.id : undefined;
    const isMap = key.startsWith('mindmaps_') || exportArgs?.object.kind === 'mindmap';
    const mapId = 'mapId' in args ? args.mapId : exportArgs?.object.kind === 'mindmap' ? exportArgs.object.id : key === 'mindmaps_create' && 'operationId' in args ? args.operationId : undefined;
    const permit = (a: Action = action, target = mapId) => isMap ? mapAllowed(args.projectId, a, target) : key.startsWith('operations_') ? allowed(args.projectId, a) || mapAllowed(args.projectId, a) : allowed(args.projectId, a, noteId);
    const action = (key === 'notes_read' || key === 'mindmaps_read') && 'source' in args && args.source === 'draft' ? 'draft_read' : actions[key];
    if (!permit()) return Promise.resolve(fail('permission_denied', 'authorize', '此连接未获目标范围和动作授权'));
    if (isMap && (key === 'mindmaps_create' && (authorize()?.mindmaps?.objects !== 'all' || !mapAllowed(args.projectId, 'read')))) return Promise.resolve(fail('permission_denied', 'authorize', '新建导图须项目 read/create 授权'));
    if (['notes_create', 'notes_markdown_copy'].includes(key) && (authorize()?.objects !== 'all' || !allowed(args.projectId, 'read'))) return Promise.resolve(fail('permission_denied', 'authorize', '对象白名单授权不包含新建对象'));
    if (key === 'operations_retry') { const a = requests.operations_retry.parse(args); return retry(a.projectId, a.operationId); }

    if (key === 'operations_cancel') {
      const a = requests.operations_cancel.parse(args);
      void ledger?.get(a.operationId).then(r => {
        const c = runtime.controls.get(a.operationId);
        if (r && visible(r, 'edit') && visible(r) && r.projectId === a.projectId && c && c.principal === principal() && !c.started) c.controller.abort();
      }).catch(() => undefined);
    }
    if (runtime.queued >= 16) return Promise.resolve(fail('budget_exceeded', 'retry', '应用操作队列已满'));
    const operationId = 'operationId' in args ? args.operationId : null;
    base.operationId = operationId;
    const canonical = JSON.stringify({ name, args });
    const mutating = ['notes_create', 'notes_patch', 'notes_save', 'notes_markdown_copy', 'mindmaps_create', 'mindmaps_edit', 'mindmaps_save', 'documents_export_source'].includes(key);
    const owner = principal()!, admittedGrant = authorize();
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const control = { controller, started: false, principal: owner, projectId: args.projectId, noteId: key === 'notes_create' ? operationId : noteId ?? null };
    if (mutating && operationId && !runtime.controls.has(operationId)) runtime.controls.set(operationId, control);
    runtime.queued++;
    let record: OperationRecord | null = null;
    let observed: OperationRecord | null = null;
    let fresh = false;
    const cancelled = (): ApplicationResult => ({ ...base, state: 'cancelled', error: null });
    // Identity admission starts before waiting for the business queue. A queued intent survives a restart.
    const admission = mutating && operationId ? (async (): Promise<ApplicationResult | null> => {
      try {
        if (!ledger) return fail('app_unavailable', 'retry', '持久操作仓储不可用');
        const fingerprint = framedHash('mosaicmind.application.operation.v1', canonical);
        const prior = await ledger.get(operationId);
        if (prior && !visible(prior, action)) return fail('not_visible', 'none', '原操作不可见');
        if (prior && prior.fingerprint !== fingerprint) return fail('operation_mismatch', 'correct_arguments', 'operationId 已绑定其他请求');
        const claimed = prior ?? await ledger.claim({ operationId, principalId: owner, correlationId, projectId: args.projectId, noteId: control.noteId,
          ...(exportArgs ? { object: exportArgs.object } : isMap && mapId ? { object: { kind: 'mindmap' as const, id: mapId } } : {}), command: key as OperationRecord['command'], fingerprint, phase: 'queued', result: null, recovery: { command: key as OperationRecord['command'], args } });
        if (!visible(claimed, action)) return fail('not_visible', 'none', '原操作不可见');
        if (claimed.fingerprint !== fingerprint) return fail('operation_mismatch', 'correct_arguments', 'operationId 已绑定其他请求');
        return null;
      } catch (e) {
        if (/SQLITE_FULL|database or disk is full|disk full/i.test(String(e))) return fail('unknown', 'query_operation', '本地存储空间不足；请释放应用外磁盘空间，再查询原 operationId，不删除身份或更换请求');
        return /application_(identity|recovery)_budget/.test(String(e)) ? fail('budget_exceeded', 'none', '持久操作活动/恢复预算已满；请查询 operations_capacity，维护终态并处理未决任务；原身份保留') : fail('unknown', 'query_operation', '持久操作准入未核实，请保留原请求');
      }
    })() : Promise.resolve(null);
    const execute = async (): Promise<ApplicationResult> => {
      const rejected = await admission; if (rejected) return rejected;
      if (!permit()) return fail('permission_denied', 'authorize', '授权已撤销');
      if (store.getState().closing) return fail('app_unavailable', 'retry', '应用正在关闭');
      try {
        if (!ledger) return fail('app_unavailable', 'retry', '持久操作仓储不可用，未执行业务');
        if (key === 'operations_capacity' || key === 'operations_maintain') {
          if (key === 'operations_maintain' && !(authorize()?.objects === 'all' && allowed(args.projectId, 'read') && allowed(args.projectId, 'edit') && (!authorize()?.mindmaps || authorize()?.mindmaps?.objects === 'all' && mapAllowed(args.projectId, 'read') && mapAllowed(args.projectId, 'edit'))))
            return fail('permission_denied', 'authorize', '维护需要当前项目全部对象 read/edit 授权');
          const maintained = key === 'operations_maintain' ? await ledger.maintain(owner, args.projectId) : undefined;
          const capacity = await ledger.capacity();
          if (authorize() !== admittedGrant) return fail('permission_denied', 'authorize', '授权已变化');
          return { ...base, data: { capacity, ...(maintained === undefined ? {} : { maintained }) } };
        }
        if (key === 'operations_list') {
          const a = requests.operations_list.parse(args), page = await ledger.list(owner, a.projectId, a.after, authorize()!.objects, authorize()?.mindmaps, authorize()?.actions);
          if (authorize() !== admittedGrant || principal() !== owner || !permit('read')) return fail('permission_denied', 'authorize', '授权已变化');
          // Repository filters object and current project visibility before applying the page limit.
          const shown: OperationRecord[] = []; for (const r of page) if (visible(r) && await currentScope(r)) shown.push(r);
          if (authorize() !== admittedGrant || principal() !== owner || !permit('read')) return fail('permission_denied', 'authorize', '授权已变化');
          return { ...base, data: { operations: shown.filter(r => visible(r)).map(r => ({ operationId: r.operationId, noteId: r.result?.noteId ?? r.noteId, state: ['queued', 'running'].includes(r.phase) ? r.phase : r.result?.state ?? 'unknown', ...(r.object ? { object: r.object } : {}) })), nextOperation: page.length === 50 ? page.at(-1)!.operationId : null } };
        }
        if (['operations_get', 'operations_retry', 'operations_cancel'].includes(key)) {
          const a = requests.operations_get.parse(args), r = await ledger.get(a.operationId);
          if (!r || r.projectId !== a.projectId || !visible(r) || !await currentScope(r) || !visible(r)) return fail('not_visible', 'none', '原操作不可见');
          observed = r;
          base.correlationId = r.correlationId ?? r.result?.correlationId ?? correlationId;
          if (key === 'operations_get' && runtime.controls.has(a.operationId) && r.phase !== 'settled') return {
            ...base, ...(r.object ? { object: r.object } : {}), noteId: r.noteId, data: { operationPhase: r.phase }, state: 'queried' };
          if (key === 'operations_cancel') {
            if (!visible(r, 'edit')) return fail('permission_denied', 'authorize', '取消需要原对象编辑授权');
            const live = runtime.controls.get(a.operationId);
            if (live?.started || r.phase === 'running') return r.result?.state === 'committed' ? r.result : fail('unknown', 'query_operation', '任务已进入不可取消步骤；请核实原结果');
            if (r.phase === 'settled') return r.result ?? fail('unknown', 'query_operation', '原结果不可核实');
            const result: ApplicationResult = { ...base, state: 'cancelled', error: null };
            await ledger.put({ ...r, phase: 'settled', result, recovery: null }); confirmations.delete(a.operationId); exportApprovals.delete(a.operationId);
            return result;
          }
          // The domain receipt is the authority across a crash between commit and ledger update.
          if (r.object?.kind === 'mindmap' && r.phase !== 'settled' && r.recovery?.mapIntent) {
            const intent = await recoveredIntent(r), receipt = await maps?.repository.receipt(intent);
            if (receipt) {
              const result: ApplicationResult = { ...base, object: r.object, state: 'committed', revision: receipt.revision, data: { mapReceipt: receipt } };
              await ledger.put({ ...r, phase: 'settled', result, recovery: null }); return result;
            }
          }
          if (r.command !== 'documents_export_source' && !r.object && r.phase !== 'settled' && r.command !== 'notes_patch') {
            const receipt = await repository.inspectApplicationReceipt?.(r);
            if (receipt) {
              if (!allowed(a.projectId, 'read', receipt.noteId)) return fail('not_visible', 'none', '原操作不可见');
              const result: ApplicationResult = { ...(r.result ?? base), state: 'committed', noteId: receipt.noteId, revision: receipt.revision, error: null,
                data: { receipt: { operationId: a.operationId, noteId: receipt.noteId, revision: receipt.revision } } };
              await ledger.put({ ...r, phase: 'settled', result, recovery: null }); return result;
            }
          }
          if (r.command === 'documents_export_source' && r.recovery?.exportSnapshot && r.phase === 'awaiting_user') rememberExport(r);
          if (r.command === 'notes_markdown_copy' && r.recovery?.copy && ['awaiting_user', 'unknown'].includes(r.result?.state ?? 'unknown')) {
            const s = store.getState(), current = s.captureCopy(true), p = r.recovery;
            if (Date.now() > (p.expires ?? 0)) {
              const result = fail('version_conflict', 'none', '原确认已过期，未创建副本；固定恢复输入已清理');
              await ledger.put({ ...r, phase: 'settled', result, recovery: null }); return result;
            }
            if (s.active?.id === p.copy!.originId && originHash() !== p.originSnapshotHash) {
              const result = fail('version_conflict', 'none', '原富文本快照已变化，原确认失效');
              await ledger.put({ ...r, phase: 'settled', result, recovery: null }); return result;
            }
            if (current && s.active?.id === p.copy!.originId && current.originId === p.copy!.originId && framedHash('mosaicmind.confirmation.v1', JSON.stringify(documentCopySchema.parse(current).draft)) === p.snapshotHash &&
              current.originRevision === p.copy!.originRevision && allowed(a.projectId, 'create', p.copy!.originId) && authorize()?.objects === 'all') {
              // Reconnection/restart requires a fresh trusted UI approval bound to the new grant.
              const result: ApplicationResult = { ...(r.result ?? base), state: 'awaiting_user', error: { code: 'confirmation_required', message: '请在可信窗口重新审阅固定副本并确认原任务', retryable: true, next: 'query_operation' } };
              confirmations.set(a.operationId, { request: p.copy!, expires: p.expires!, sessionId: s.session!.sessionId, localVersion: s.session!.localVersion, originHash: p.originSnapshotHash!, grant: authorize()!, result });
              await ledger.put({ ...r, result, phase: 'awaiting_user' }); return result;
            }
          }
          if (r.command === 'documents_export_source' && r.phase === 'running') return { ...base, ...(r.object ? { object: r.object } : {}), state: 'unknown', data: { operationPhase: 'running' }, error: { code: 'unknown', next: 'query_operation', retryable: true, message: '原文件选择或发布结果尚未核实；不重选目标' } };
          return r.result ?? fail('unknown', 'query_operation', '原操作执行结果未核实；不会重放不确定补丁');
        }
        if (mutating && operationId) {
          const existing = await ledger.get(operationId);
          if (existing && (!visible(existing, action) || !await currentScope(existing))) return fail('not_visible', 'none', '原操作不可见');
          const fingerprint = framedHash('mosaicmind.application.operation.v1', canonical);
          if (existing && existing.fingerprint !== fingerprint) return fail('operation_mismatch', 'correct_arguments', 'operationId 已绑定其他请求');
          if (!existing) return fail('unknown', 'query_operation', '已准入操作身份未核实');
          record = existing;
          base.correlationId = record.correlationId ?? record.result?.correlationId ?? correlationId;
          if (!visible(record, action)) return fail('not_visible', 'none', '原操作不可见');
          if (record.fingerprint !== fingerprint) return fail('operation_mismatch', 'correct_arguments', 'operationId 已绑定其他请求');
          fresh = existing.phase === 'queued' && !existing.result;
          if (record.phase === 'settled') { observed = record; return record.result ?? fail('unknown', 'query_operation', '终态原结果未核实；不重新执行原任务'); }
          if (record.result?.state === 'committed' || record.result?.state === 'draft_applied' || record.result?.state === 'cancelled') return record.result;
          if (record.command === 'documents_export_source' && record.result?.state === 'awaiting_user') { rememberExport(record); return record.result; }
          if (record.command === 'documents_export_source' && record.recovery?.exportStarted) return record.result ?? fail('unknown', 'query_operation', '原文件目标授权待核实，不重新选择路径');
          if (record.recovery?.save) saves.set(operationId, record.recovery.save);
          if (!fresh && ['notes_patch', 'mindmaps_edit'].includes(record.command) && record.phase === 'running') { control.started = true; return fail('unknown', 'query_operation', '补丁可能已应用；不重放不确定编辑'); }
          if (!fresh && record.command === 'notes_markdown_copy' && record.result?.state === 'awaiting_user') return record.result;
          if (controller.signal.aborted) return cancelled();
          record = { ...record, phase: 'running' }; await ledger.put(record);
        }
        if (controller.signal.aborted) return cancelled();
        if (!permit() || principal() !== owner || mutating && authorize() !== admittedGrant) return fail('permission_denied', 'authorize', '授权已变化');
        if (key === 'documents_export_source') {
          const a = requests.documents_export_source.parse(args);
          if (!record?.recovery) throw Error('unknown');
          if (!(isMap ? mapAllowed(a.projectId, 'read', a.object.id) : allowed(a.projectId, 'read', a.object.id))) return fail('permission_denied', 'authorize', '导出另需已保存内容读取授权');
          if (a.object.kind === 'mindmap') {
            const m = await maps?.repository.load(a.object.id);
            if (!m || m.deletedAt || m.document.projectId !== a.projectId) return fail('not_visible', 'none', '导图不可见');
            if (m.revision !== a.expectedRevision) return fail('version_conflict', 'read_state', '导图已保存版本变化');
            record = { ...record, recovery: { ...record.recovery, exportSnapshot: { kind: 'mindmap', document: m.document } } };
          } else {
            const n = await repository.find(a.object.id);
            if (!n || n.deletedAt || (n.projectId ?? null) !== a.projectId) return fail('not_visible', 'none', '笔记不可见');
            if (n.revision !== a.expectedRevision) return fail('version_conflict', 'read_state', '笔记已保存版本变化');
            if (n.content.format !== 'markdown') return fail('invalid_arguments', 'none', '旧 TipTap 不转换');
            record = { ...record, recovery: { ...record.recovery, exportSnapshot: { kind: 'note', title: n.title, source: n.content.source, ...n.content.textFormat } } };
            // textFormat.encoding is not part of the durable export schema.
            delete (record.recovery!.exportSnapshot as { encoding?: string }).encoding;
          }
          await ledger.put(record);
          rememberExport(record);
          return { ...base, object: a.object, noteId: a.object.kind === 'note' ? a.object.id : null, revision: a.expectedRevision,
            state: 'awaiting_user', error: { code: 'confirmation_required', next: 'query_operation', retryable: true, message: '请在应用连接面板确认固定已保存快照导出并选择新文件目标；不覆盖已有文件。' }, data: {} };
        }
        if (isMap) {
          if (!maps) return fail('app_unavailable', 'retry', '独立导图工作区不可用');
          return await executeMindmap(key, args, { maps, base, record,
            objects: authorize()!.mindmaps!.objects,
            permitted: () => authorize() === admittedGrant && permit(), started: () => { control.started = true; },
            persist: async intent => { if (!record?.recovery) throw Error('unknown'); const updated = { ...record, recovery: { ...record.recovery, mapIntent: intent } }; await ledger.put(updated); record = updated; },
            canNavigate: () => { const n = store.getState(); return n.projectId === args.projectId && !n.closing && !n.busy && !n.editorInvalid && !n.recoveryHold && n.saveStatus === 'saved' && !n.session?.composing; },
            navigate: () => navigate?.('mindmap'),
          });
        }
        if (key === 'notes_list') {
          const a = requests.notes_list.parse(args), grant = authorize()!;
          if (grant.objects !== 'all') return fail('permission_denied', 'authorize', '列表查询需要项目列表授权；可按已授权对象 ID 读取');
          const page = await repository.listPage({ projectId: a.projectId, query: a.query, view: 'notes' }, a.cursor, 50);
          if (!permit('read') || authorize()?.objects !== 'all') return fail('permission_denied', 'authorize', '授权已撤销或收窄');
          return { ...base, data: { items: page.items.map(n => ({ id: n.id, title: n.title, revision: n.revision })), nextCursor: page.nextCursor } };
        }
        if (key === 'notes_create') {
          const a = requests.notes_create.parse(args);
          control.started = true;
          const note = await store.getState().createSavedDocument({ projectId: a.projectId, title: a.title, content: markdownContent(a.source) }, a.operationId);
          return { ...base, state: 'committed', noteId: note.id, revision: note.revision,
            data: { receipt: { operationId: a.operationId, noteId: note.id, revision: note.revision } } };
        }
        if (key === 'notes_save' && operationId && saves.has(operationId)) {
          const original = saves.get(operationId)!;
          const receipt = await repository.inspectSave(original);
          if (receipt) return { ...base, noteId: receipt.id, state: 'committed', revision: receipt.revision,
            data: { receipt: { operationId, noteId: receipt.id, revision: receipt.revision } } };
          const a = requests.notes_save.parse(args), recovery = store.getState().draftRecovery;
          const active = store.getState();
          if (active.session?.sessionId === a.sessionId && active.session.localVersion === original.version && active.session.baseRevision === original.revision && !active.session.composing) {
            control.started = true;
            await active.saveExternal(a.operationId, original, () => authorize() === admittedGrant && allowed(a.projectId, 'save', a.noteId));
            const resolved = await repository.inspectSave(original);
            if (resolved) return { ...base, noteId: resolved.id, state: 'committed', revision: resolved.revision, data: { receipt: { operationId, noteId: resolved.id, revision: resolved.revision } } };
            return fail('unknown', 'query_operation', '原固定保存仍未核实，未替换其他 pending 或提升 revision');
          }
          if (record?.recovery?.originCreatedAt && store.getState().session?.sessionId !== a.sessionId) {
            const grant = authorize(); control.started = true;
            await recovery?.retryExternal(original, a.sessionId, record.recovery.originCreatedAt,
              () => authorize() === grant && allowed(a.projectId, 'save', original.id) && !store.getState().closing);
            const resolved = await repository.inspectSave(original);
            if (resolved) { await store.getState().refresh(); return { ...base, noteId: resolved.id, state: 'committed', revision: resolved.revision,
              data: { receipt: { operationId, noteId: resolved.id, revision: resolved.revision } } }; }
            return fail('unknown', 'query_operation', '原固定保存尚未核实；恢复日志及当前草稿均保留，没有采纳新 revision');
          }
        }
        const note = await repository.find(noteId!);
        if (!note || note.deletedAt || (note.projectId ?? null) !== args.projectId) return fail('not_visible', 'none', '对象不可见');
        // Recheck after asynchronous reads; grant revocation prevents new mutation/read disclosure.
        if (!permit()) return fail('permission_denied', 'authorize', '授权已撤销');
        if (controller.signal.aborted) return cancelled();
        base.noteId = note.id; base.revision = note.revision;
        if (key === 'notes_open') {
          const s = store.getState();
          const map = maps?.get();
          if (map && (map.composing || map.edit || map.phase !== 'saved')) return fail('confirmation_required', 'read_state', '请先在应用处理当前导图草稿或组合输入');
          if (s.projectId !== args.projectId) return fail('confirmation_required', 'read_state', '请先在界面切换到此授权项目，再继续原打开请求');
          if (s.session?.composing) return fail('ime_busy', 'finish_composition', '请先完成当前组合输入');
          if (s.busy || s.editorInvalid || s.saveStatus !== 'saved' || s.recoveryHold) return fail('confirmation_required', 'read_state', '请在应用中先处理当前草稿和保存状态，再重试打开');
          await s.openNote(note.id);
          if (store.getState().active?.id !== note.id) return fail('app_unavailable', 'retry', '应用未能打开指定对象');
        }
        const s = store.getState(), session = s.active?.id === note.id ? s.session : null;
        if (key === 'notes_state') return { ...base, sessionId: session?.sessionId ?? null, localVersion: session?.localVersion ?? null,
          data: { saveStatus: session ? s.saveStatus : 'saved', noteState: { savedRevision: note.revision, committedVersion: session?.committedVersion ?? null, composing: session?.composing ?? false, recoveryHold: session ? !!s.recoveryHold : false } } };
        if (key === 'notes_read') {
          const a = requests.notes_read.parse(args);
          if (a.expectedRevision !== undefined && note.revision !== a.expectedRevision || a.source === 'draft' && (a.sessionId !== undefined && session?.sessionId !== a.sessionId || a.localVersion !== undefined && session?.localVersion !== a.localVersion)) return fail('version_conflict', 'read_state', '范围读取快照已变化');
          const content = a.source === 'saved' ? note.content : session?.draft.content;
          if (!content) return fail('session_expired', 'open_document', '未找到当前编辑会话');
          if (content.format !== 'markdown') return fail('confirmation_required', 'none', '旧 TipTap 保留原格式；本阶段尚未接入其正文范围读取');
          if (a.offset > content.source.length) return fail('invalid_arguments', 'correct_arguments', '范围超出正文');
          if (!sourceBoundary(content.source, a.offset)) return fail('invalid_arguments', 'correct_arguments', '读取起点不能切开 CRLF 或 Unicode 代理对');
          let end = Math.min(content.source.length, a.offset + a.limit);
          if (!sourceBoundary(content.source, end)) end--;
          if (end === a.offset && end < content.source.length) return fail('invalid_arguments', 'correct_arguments', '范围不足以读取完整 CRLF 或 Unicode 字符；请增大 limit');
          return { ...base, ...(a.source === 'draft' ? { sessionId: session!.sessionId, localVersion: session!.localVersion, revision: session!.baseRevision } : {}),
            data: { title: a.source === 'saved' ? note.title : session!.draft.title, format: 'markdown', source: content.source.slice(a.offset, end),
              offset: a.offset, nextOffset: end < content.source.length ? end : null, total: content.source.length } };
        }
        if (!session) return fail('session_expired', 'open_document', '需要当前活动文档编辑会话');
        base.sessionId = session.sessionId; base.localVersion = session.localVersion; base.revision = session.baseRevision;
        if (key === 'notes_open') navigate?.('note');
        if (key === 'notes_open') return { ...base, data: { saveStatus: s.saveStatus } };
        const a = key === 'notes_patch' ? requests.notes_patch.parse(args) : key === 'notes_markdown_copy' ? requests.notes_markdown_copy.parse(args) : requests.notes_save.parse(args);
        if (session.sessionId !== a.sessionId) return fail('session_expired', 'read_state', '编辑会话已变化');
        if (session.composing) return fail('ime_busy', 'finish_composition', '组合输入期间不能外部编辑或提交');
        if (session.localVersion !== a.localVersion || session.baseRevision !== a.expectedRevision || note.revision !== a.expectedRevision)
          return fail('version_conflict', 'read_state', '原文或本地版本已变化；没有重新定位补丁或更新 expectedRevision');
        if (s.busy || s.editorInvalid || s.recoveryHold || s.saveStatus === 'error' || s.saveStatus === 'saving')
          return fail('confirmation_required', 'read_state', '请先在应用中处理未确认保存、恢复或错误状态');
        if (key === 'notes_markdown_copy') {
          const copy = s.captureCopy(true);
          if (!copy) return fail('invalid_arguments', 'read_state', '当前不是可转换的旧 TipTap 会话');
          copy.operationId = a.operationId;
          const originalHash = originHash();

          const result: ApplicationResult = { ...base, state: 'awaiting_user', data: {}, error: { code: 'confirmation_required', message: '请在 AI 与外部连接面板明确确认此固定草稿的有损转换；原 TipTap 保留。', retryable: true, next: 'query_operation' } };
          if (record) { const next = { ...record, recovery: { command: 'notes_markdown_copy' as const, args, copy: structuredClone(copy), expires: Date.now() + 300000, generation: authorize()?.generation ?? authorize()!.clientId, originSnapshotHash: originalHash, snapshotHash: framedHash('mosaicmind.confirmation.v1', JSON.stringify(documentCopySchema.parse(copy).draft)) } }; await ledger.put(next); record = next; }
          confirmations.set(a.operationId, { request: structuredClone(copy), expires: record?.recovery?.expires ?? Date.now() + 300000, sessionId: session.sessionId, localVersion: a.localVersion, originHash: originalHash, grant: admittedGrant!, result });
          return result;
        }
        if (key === 'notes_patch') {
          const patchArgs = requests.notes_patch.parse(args);
          if (session.draft.content.format !== 'markdown') return fail('invalid_arguments', 'none', '不转换旧 TipTap');
          validateSourcePatches(session.draft.content.source, patchArgs.patches);
          if (controller.signal.aborted) return cancelled();
          control.started = true;
          if (!markdownEditor(store)?.patch(patchArgs.patches)) return fail('app_unavailable', 'open_document', '当前 Markdown 编辑器不可用或插入换行格式不符');
          return { ...base, state: 'draft_applied', localVersion: store.getState().session?.localVersion ?? session.localVersion, data: { saveStatus: store.getState().saveStatus } };
        }
        if (session.localVersion === session.committedVersion) return fail('invalid_arguments', 'read_state', '当前会话已保存；没有为新 operationId 创建写入');
        const fixed: SaveIntent = saves.get(a.operationId) ?? { id: note.id, draft: structuredClone(session.draft), revision: session.baseRevision, version: session.localVersion, operationId: a.operationId };
        saves.set(a.operationId, fixed);
        if (record?.recovery) { const next = { ...record, recovery: { ...record.recovery, save: fixed, originCreatedAt: note.createdAt } }; await ledger.put(next); record = next; }
        if (!permit() || principal() !== owner || mutating && authorize() !== admittedGrant) return fail('permission_denied', 'authorize', '授权已变化');
        if (controller.signal.aborted) return cancelled();
        control.started = true;
        await s.saveExternal(a.operationId, fixed, () => authorize() === admittedGrant && allowed(a.projectId, 'save', a.noteId));
        const receipt = await repository.inspectSave(fixed);
        if (!receipt) return fail('unknown', 'query_operation', '尚未核实本次原操作回执，草稿仍保留；原请求重试先核对回执');
        return { ...base, state: 'committed', revision: receipt.revision,
          data: { receipt: { operationId: a.operationId, noteId: receipt.id, revision: receipt.revision }, saveStatus: store.getState().saveStatus } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (isMap && ['permission_denied', 'not_visible', 'invalid_arguments', 'version_conflict', 'session_expired', 'ime_busy', 'confirmation_required', 'app_unavailable', 'operation_mismatch', 'budget_exceeded'].includes(message))
          return fail(message as NonNullable<ApplicationResult['error']>['code'], message === 'invalid_arguments' || message === 'operation_mismatch' ? 'correct_arguments' : message === 'permission_denied' ? 'authorize' : message === 'ime_busy' ? 'finish_composition' : 'read_state', message);
        if (isMap && /conflict/.test(message)) return fail('version_conflict', 'read_state', '导图持久版本冲突；原草稿保留');
        if (/application_(identity|recovery)_budget/.test(String(error))) return fail('budget_exceeded', record ? 'retry' : 'none', '持久操作身份或恢复预算已满；未淘汰原身份或草稿');
        if (error instanceof RepositoryError && error.kind === 'conflict') return fail('version_conflict', 'read_state', '持久版本冲突；保留草稿');
        if (error instanceof Error && error.message === 'invalid_patch') return fail('invalid_arguments', 'correct_arguments', '补丁范围、重叠、Unicode 边界或原文前置条件无效');
        return fail(operationId ? 'unknown' : 'failed', operationId ? 'query_operation' : 'retry', '本次结果未核实；没有暴露正文或存储路径');
      }
    };
    const query = ['operations_capacity', 'notes_state', 'mindmaps_list', 'mindmaps_read', 'mindmaps_state', 'notes_list', 'notes_read', 'operations_get', 'operations_list'].includes(key);
    const promise = (query ? Promise.resolve() : runtime.tail).then(execute).then(async result => {
      let checked: ApplicationResult = resultSchema.parse(commandRegistry[key]!.output.parse(result));
      if (!mutating && controller.signal.aborted && !['operations_cancel', 'operations_retry'].includes(key)) checked = cancelled();
      if (record && ledger && record.phase !== 'settled') {
        const terminal = ['committed', 'draft_applied', 'cancelled', 'conflict'].includes(checked.state) || checked.state === 'failed' && !checked.error?.retryable && checked.error?.code !== 'permission_denied';
        try { await ledger.put({ ...record, result: checked, phase: checked.state === 'awaiting_user' ? 'awaiting_user' : terminal ? 'settled' : control.started ? 'running' : 'queued', recovery: terminal ? null : record.recovery }); }
        catch (error) { checked = fail('unknown', 'query_operation', /SQLITE_FULL|database or disk is full|disk full/i.test(String(error)) ? '本地存储空间不足；领域提交可能已完成。释放应用外磁盘空间后查询原 operationId，保留草稿和原请求' : '持久任务结果未核实，请查询原操作；领域提交可能已完成'); }
      }
      try {
      if (checked.object?.kind === 'mindmap') {
        const current = await mapMetadata(checked.object.id);
        if (!current || current.deletedAt || current.projectId !== args.projectId || !mapAllowed(args.projectId, action, checked.object.id)) return fail('not_visible', 'none', '导图结果不在当前授权范围');
        if (key === 'mindmaps_read' && 'source' in args && args.source === 'saved' && 'expectedRevision' in args && current.revision !== args.expectedRevision) return fail('version_conflict', 'read_state', '导图版本已变化，请从头读取固定版本');
        if (key === 'mindmaps_read' && 'source' in args && args.source === 'draft') {
          const session = maps?.get(checked.object.id);
          if (!session || !('sessionId' in args) || !('localVersion' in args) || session.sessionId !== args.sessionId || session.version !== args.localVersion)
            return fail('version_conflict', 'read_state', '草稿版本已变化，请重新读取状态');
        }
      }
      // Never expose a receipt/body after revocation or narrowing, including newly created targets.
        if (observed && (!await currentScope({ ...observed, result: checked }) || !visible({ ...observed, result: checked }))) return fail('not_visible', 'none', '原操作不可见');
        if (checked.noteId) {
          const current = await repository.find(checked.noteId);
          if (current && (current.deletedAt || (current.projectId ?? null) !== args.projectId)) return fail('not_visible', 'none', '对象已不在当前范围');
        }
      } catch { return fail(operationId ? 'unknown' : 'failed', operationId ? 'query_operation' : 'retry', '当前可见范围未能核实，未披露原结果'); }
      if (!permit() || principal() !== owner || mutating && ['committed', 'draft_applied', 'awaiting_user'].includes(checked.state) && authorize() !== admittedGrant || checked.noteId && !allowed(args.projectId, action, checked.noteId)) return fail('permission_denied', 'authorize', '授权已变化');
      return checked;
    }).catch(() => fail(operationId ? 'unknown' : 'failed', operationId ? 'query_operation' : 'retry', '应用结果校验或执行未核实；写入可能已完成，请查询原 operationId')).finally(() => {
      runtime.queued--; signal?.removeEventListener('abort', abort);
      if (operationId && runtime.controls.get(operationId) === control) runtime.controls.delete(operationId);
      if (operationId) saves.delete(operationId);
    });
    if (!query) runtime.tail = promise.then(() => undefined, () => undefined);
    return promise;
  };
  const pendingConfirmations = () => [...confirmations.entries()].filter(([, p]) => authorize() === p.grant && allowed(p.request.projectId, 'create', p.request.originId)).map(([operationId, p]) => ({ operationId, noteId: p.request.originId, title: p.request.draft.title, expires: p.expires }));
  // This method is only held by the local connection UI. There is no MCP confirmation tool.
  const confirm = async (operationId: string, approve: boolean): Promise<ApplicationResult | null> => {
    const p = confirmations.get(operationId);
    if (!p) return null;
    const error = (code: NonNullable<ApplicationResult['error']>['code'], message: string): ApplicationResult => ({ ...p.result, state: 'failed', error: { code, message, retryable: false, next: 'none' } });
    let submitted = false;
    let live: Runtime['controls'] extends Map<string, infer C> ? C : never;
    const perform = async (): Promise<ApplicationResult> => {
      const entry = await ledger?.get(operationId);
      if (!entry) return error('unknown', '原任务状态未核实');
      if (entry.phase === 'settled') return entry.result ?? error('unknown', '原任务状态未核实');
      if (entry.phase !== 'awaiting_user') return error('unknown', '原任务已进入系统步骤，请核实原回执');
      const s = store.getState(), current = s.captureCopy(true);
      if (!allowed(p.request.projectId, 'create', p.request.originId) || authorize() !== p.grant || authorize()?.objects !== 'all') return error('permission_denied', '原授权已撤销或变化');
      if (!approve) return { ...p.result, state: 'cancelled', error: null };
      if (Date.now() > p.expires || !current || s.active?.id !== p.request.originId || current.originId !== p.request.originId || s.session?.sessionId !== p.sessionId || s.session.localVersion !== p.localVersion ||
        current.originRevision !== p.request.originRevision || originHash() !== p.originHash || JSON.stringify(documentCopySchema.parse(current).draft) !== JSON.stringify(documentCopySchema.parse(p.request).draft))
        return error('version_conflict', '确认已过期或固定草稿已变化；未创建副本，请重新审阅');
      live = { controller: new AbortController(), started: true, principal: entry.principalId, projectId: entry.projectId, noteId: entry.noteId };
      runtime.controls.set(operationId, live);
      await ledger!.put({ ...entry, phase: 'running', recovery: entry.recovery ? { ...entry.recovery, generation: p.grant.generation ?? p.grant.clientId } : null });
      const latest = store.getState(), snapshot = latest.captureCopy(true);
      if (authorize() !== p.grant || latest.closing) return error('permission_denied', '授权或应用状态已变化');
      if (!snapshot || latest.active?.id !== p.request.originId || snapshot.originId !== p.request.originId || latest.session?.sessionId !== p.sessionId || latest.session.localVersion !== p.localVersion ||
        originHash() !== p.originHash || JSON.stringify(documentCopySchema.parse(snapshot).draft) !== JSON.stringify(documentCopySchema.parse(p.request).draft)) return error('version_conflict', '确认后草稿已变化，未提交');
      submitted = true;
      const ok = await s.copyDocument(p.request, () => authorize() === p.grant && allowed(p.request.projectId, 'create', p.request.originId) &&
        originHash() === p.originHash && store.getState().session?.sessionId === p.sessionId && store.getState().session?.localVersion === p.localVersion), note = store.getState().copyTask?.note;
      return ok && note ? { ...p.result, state: 'committed', noteId: note.id, revision: note.revision, error: null,
        data: { receipt: { operationId, noteId: note.id, revision: note.revision } } }
        : { ...p.result, state: 'unknown', error: { code: 'unknown', message: '副本结果未核实；在文件菜单重试原持久任务，原草稿保留。', retryable: true, next: 'query_operation' } };
    };
    confirmations.delete(operationId);
    // UI approval joins the same serialized queue and updates the original operation receipt.
    const promise = runtime.tail.then(perform).then(async result => {
      const checked = resultSchema.parse(result);
      const entry = await ledger!.get(operationId);
      if (!entry) return error('unknown', '原任务状态未核实');
      if (!submitted && checked.error?.code === 'permission_denied') {
        await ledger!.put({ ...entry, phase: 'awaiting_user' }); return checked;
      }
      await ledger!.put({ ...entry, result: checked, phase: checked.state === 'unknown' ? 'running' : 'settled', recovery: checked.state === 'unknown' ? entry.recovery : null });
      return checked;
    }).finally(() => { if (runtime.controls.get(operationId) === live) runtime.controls.delete(operationId); });
    runtime.tail = promise.then(() => undefined, () => undefined);
    return promise;
  };
  const retry = async (projectId: string | null, operationId: string) => {
    const r = await ledger?.get(operationId);
    if (!r || !visible(r) || r.projectId !== projectId || !r.recovery || r.phase === 'settled' && !r.result?.error?.retryable) return run('operations_get', { projectId, operationId });
    if (r.command === 'notes_markdown_copy' || r.command === 'documents_export_source' && !!r.recovery.exportSnapshot) return run('operations_get', { projectId, operationId });
    return run(r.command, r.recovery.args);
  };
  const confirmExport = async (operationId: string): Promise<ApplicationResult | null> => {
    const approval = exportApprovals.get(operationId);
    if (!approval || authorize() !== approval) return null;
    const job = runtime.tail.then(async () => {
      let r = await ledger?.get(operationId);
      if (!r || r.command !== 'documents_export_source' || !visible(r, 'export') || !visible(r, 'read') || !await currentScope(r)) return null;
      if (r.phase === 'settled') return r.result;
      if (!r.recovery?.exportSnapshot || r.recovery.exportStarted && !exportRuns.has(operationId)) return run('operations_get', { projectId: r.projectId, operationId });
      if (authorize() !== approval) return null;
      r = { ...r, phase: 'running', recovery: { ...r.recovery, exportStarted: true } };
      await ledger!.put(r); exportRuns.add(operationId);
      const permitted = async () => authorize() === approval && visible(r!, 'export') && visible(r!, 'read') && await currentScope(r!) && authorize() === approval && visible(r!, 'export') && visible(r!, 'read');
      let result: ApplicationResult;
      try {
        const file = await publishSourceExport(r, permitted);
        result = { ...r.result!, state: file ? 'committed' : 'cancelled', error: null, data: file ? { file } : {} };
      } catch { result = { ...r.result!, state: 'unknown', error: { code: 'unknown', next: 'query_operation', retryable: true, message: '文件发布尚未核实；保留原快照与任务，不重新选择路径或声称撤销。' } }; }
      await ledger!.put({ ...r, result, phase: result.state === 'unknown' ? 'running' : 'settled', recovery: result.state === 'unknown' ? r.recovery : null });
      if (result.state !== 'unknown') exportApprovals.delete(operationId);
      if (!await permitted()) return null;
      return resultSchema.parse(result);
    });
    runtime.tail = job.then(() => undefined, () => undefined);
    return job;
  };
  const pendingExports = () => [...exportApprovals].filter(([, grant]) => authorize() === grant).map(([operationId]) => ({ operationId, ...exportPreviews.get(operationId)! }));
  const cancel = async (projectId: string | null, operationId: string) => {
    const entry = await ledger?.get(operationId);
    if (!entry || !visible(entry, 'edit') || !visible(entry) || entry.projectId !== projectId) return run('operations_cancel', { projectId, operationId });
    const c = runtime.controls.get(operationId);
    if (c && c.principal === principal() && c.projectId === projectId && !c.started) c.controller.abort();
    return run('operations_cancel', { projectId, operationId });
  };
  return { run, retry, cancel, pendingConfirmations, confirm, pendingExports, confirmExport };
}
