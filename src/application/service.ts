import { RepositoryError } from '../domain/notes';
import { markdownContent } from '../domain/noteContent';
import type { SaveIntent } from '../domain/draftRecovery';
import type { DocumentCopy } from '../domain/documentFiles';
import type { NoteRepository } from '../repositories/noteRepository';
import type { WorkspaceStore } from '../state/workspace';
import { markdownEditor } from './editorPort';
import { validateSourcePatches } from './markdownPatch';
import { framedHash } from '../services/historyHash';
import { actions, requests, resultSchema, type Action, type ApplicationResult, type CommandName } from './contracts';

/** Created by the trusted local connection manager, never deserialized from a tool call. */
export interface Grant {
  clientId: string;
  projectId: string | null;
  objects: readonly string[] | 'all';
  actions: readonly Action[];
}
const operationIdentities = new WeakMap<WorkspaceStore, Map<string, string>>();
export function createApplicationService(repository: NoteRepository, store: WorkspaceStore, authorize: () => Grant | null) {
  const identities = operationIdentities.get(store) ?? new Map<string, string>();
  operationIdentities.set(store, identities);
  type Entry = { request: string; projectId: string | null; noteId: string | null; promise: Promise<ApplicationResult>; resumable: boolean };
  const operations = new Map<string, Entry>();
  const saves = new Map<string, SaveIntent>();
  const confirmations = new Map<string, { request: DocumentCopy; expires: number; sessionId: string; localVersion: number; grant: Grant; result: ApplicationResult }>();
  let retainedBytes = 0;
  let queued = 0;
  let tail = Promise.resolve();
  const allowed = (projectId: string | null, action: Action, noteId?: string) => {
    const grant = authorize();
    return !!grant && grant.projectId === projectId && grant.actions.includes(action) &&
      (!noteId || grant.objects === 'all' || grant.objects.includes(noteId));
  };
  const run = (name: string, raw: unknown): Promise<ApplicationResult> => {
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
    const noteId = 'noteId' in args ? args.noteId : undefined;
    const action = key === 'notes_read' && 'source' in args && args.source === 'draft' ? 'draft_read' : actions[key];
    if (!allowed(args.projectId, action, noteId)) return Promise.resolve(fail('permission_denied', 'authorize', '此连接未获目标范围和动作授权'));
    if (['notes_create', 'notes_markdown_copy'].includes(key) && authorize()?.objects !== 'all') return Promise.resolve(fail('permission_denied', 'authorize', '对象白名单授权不包含新建对象'));
    if (queued >= 16) return Promise.resolve(fail('budget_exceeded', 'retry', '应用操作队列已满'));
    const operationId = 'operationId' in args ? args.operationId : null;
    base.operationId = operationId;
    const canonical = JSON.stringify({ name, args });
    if (operationId && key !== 'operations_get') {
      const fingerprint = framedHash('mosaicmind.application.operation.v1', canonical), identity = identities.get(operationId);
      if (identity && identity !== fingerprint) return Promise.resolve(fail('operation_mismatch', 'correct_arguments', 'operationId 已绑定其他请求'));
      if (!identity && identities.size >= 4096) return Promise.resolve(fail('budget_exceeded', 'none', '本次应用操作身份预算已满，不能丢弃身份后继续写入'));
      const prior = operations.get(operationId);
      if (prior && prior.request !== canonical) return Promise.resolve(fail('operation_mismatch', 'correct_arguments', 'operationId 已绑定其他请求'));
      if (prior && !prior.resumable) return prior.promise.then(result => allowed(args.projectId, action, prior.noteId ?? undefined) ? result : fail('permission_denied', 'authorize', '授权已撤销'));
      if (!prior && (operations.size >= 256 || retainedBytes + canonical.length * 2 > 8 * 1024 * 1024)) return Promise.resolve(fail('budget_exceeded', 'none', '当前连接操作记录预算已满；记录不会自动淘汰'));
      identities.set(operationId, fingerprint);
    }
    queued++;
    const execute = async (): Promise<ApplicationResult> => {
      if (!allowed(args.projectId, action, noteId)) return fail('permission_denied', 'authorize', '授权已撤销');
      if (store.getState().closing) return fail('app_unavailable', 'retry', '应用正在关闭');
      try {
        if (key === 'operations_get') {
          const a = requests.operations_get.parse(args), entry = operations.get(a.operationId);
          if (!entry || entry.projectId !== a.projectId || !allowed(a.projectId, 'read', entry.noteId ?? undefined))
            return fail('not_visible', 'none', '原操作不可见或当前连接没有记录');
          // Each operation is enqueued before this query, so it has already settled.
          const result = await entry.promise, copy = store.getState().copyTask;
          if (!allowed(a.projectId, 'read', entry.noteId ?? undefined) || result.noteId && !allowed(a.projectId, 'read', result.noteId))
            return fail('permission_denied', 'authorize', '原操作结果已不在当前授权范围');
          if (result.state === 'unknown' && copy?.request.operationId === a.operationId && copy.note) {
            if (!allowed(a.projectId, 'read', copy.note.id)) return fail('permission_denied', 'authorize', '原操作结果已不在当前授权范围');
            const resolved: ApplicationResult = { ...result, state: 'committed', noteId: copy.note.id, revision: copy.note.revision, error: null,
              data: { receipt: { operationId: a.operationId, noteId: copy.note.id, revision: copy.note.revision } } };
            entry.promise = Promise.resolve(resolved); return resolved;
          }
          return result;
        }
        if (key === 'notes_list') {
          const a = requests.notes_list.parse(args), grant = authorize()!;
          if (grant.objects !== 'all') return fail('permission_denied', 'authorize', '列表查询需要项目列表授权；可按已授权对象 ID 读取');
          const page = await repository.listPage({ projectId: a.projectId, query: a.query, view: 'notes' }, a.cursor, 50);
          if (!allowed(a.projectId, 'read') || authorize()?.objects !== 'all') return fail('permission_denied', 'authorize', '授权已撤销或收窄');
          return { ...base, data: { items: page.items.map(n => ({ id: n.id, title: n.title, revision: n.revision })), nextCursor: page.nextCursor } };
        }
        if (key === 'notes_create') {
          const a = requests.notes_create.parse(args);
          const note = await store.getState().createSavedDocument({ projectId: a.projectId, title: a.title, content: markdownContent(a.source) }, a.operationId);
          return { ...base, state: 'committed', noteId: note.id, revision: note.revision,
            data: { receipt: { operationId: a.operationId, noteId: note.id, revision: note.revision } } };
        }
        if (key === 'notes_save' && operationId && saves.has(operationId)) {
          const original = saves.get(operationId)!;
          const receipt = await repository.inspectSave(original);
          if (receipt) return { ...base, noteId: receipt.id, state: 'committed', revision: receipt.revision,
            data: { receipt: { operationId, noteId: receipt.id, revision: receipt.revision } } };
        }
        const note = await repository.find(noteId!);
        if (!note || note.deletedAt || (note.projectId ?? null) !== args.projectId) return fail('not_visible', 'none', '对象不可见');
        // Recheck after asynchronous reads; grant revocation prevents new mutation/read disclosure.
        if (!allowed(args.projectId, action, noteId)) return fail('permission_denied', 'authorize', '授权已撤销');
        base.noteId = note.id; base.revision = note.revision;
        if (key === 'notes_open') {
          const s = store.getState();
          if (s.projectId !== args.projectId) return fail('confirmation_required', 'read_state', '请先在界面切换到此授权项目，再继续原打开请求');
          if (s.session?.composing) return fail('ime_busy', 'finish_composition', '请先完成当前组合输入');
          if (s.busy || s.editorInvalid || s.saveStatus !== 'saved' || s.recoveryHold) return fail('confirmation_required', 'read_state', '请在应用中先处理当前草稿和保存状态，再重试打开');
          await s.openNote(note.id);
          if (store.getState().active?.id !== note.id) return fail('app_unavailable', 'retry', '应用未能打开指定对象');
        }
        const s = store.getState(), session = s.active?.id === note.id ? s.session : null;
        if (key === 'notes_read') {
          const a = requests.notes_read.parse(args), content = a.source === 'saved' ? note.content : session?.draft.content;
          if (!content) return fail('session_expired', 'open_document', '未找到当前编辑会话');
          if (content.format !== 'markdown') return fail('confirmation_required', 'none', '旧 TipTap 保留原格式；本阶段尚未接入其正文范围读取');
          if (a.offset > content.source.length) return fail('invalid_arguments', 'correct_arguments', '范围超出正文');
          const end = Math.min(content.source.length, a.offset + a.limit);
          return { ...base, ...(a.source === 'draft' ? { sessionId: session!.sessionId, localVersion: session!.localVersion, revision: session!.baseRevision } : {}),
            data: { title: a.source === 'saved' ? note.title : session!.draft.title, format: 'markdown', source: content.source.slice(a.offset, end),
              offset: a.offset, nextOffset: end < content.source.length ? end : null, total: content.source.length } };
        }
        if (!session) return fail('session_expired', 'open_document', '需要当前活动文档编辑会话');
        base.sessionId = session.sessionId; base.localVersion = session.localVersion; base.revision = session.baseRevision;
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
          const bytes = JSON.stringify(copy).length * 2;
          if (retainedBytes + bytes > 8 * 1024 * 1024) return fail('budget_exceeded', 'none', '确认快照超出当前连接预算');
          retainedBytes += bytes;
          const result: ApplicationResult = { ...base, state: 'awaiting_user', data: {}, error: { code: 'confirmation_required', message: '请在 AI 与外部连接面板明确确认此固定草稿的有损转换；原 TipTap 保留。', retryable: true, next: 'query_operation' } };
          confirmations.set(a.operationId, { request: structuredClone(copy), expires: Date.now() + 300000, sessionId: session.sessionId, localVersion: session.localVersion, grant: authorize()!, result });
          return result;
        }
        if (key === 'notes_patch') {
          const patchArgs = requests.notes_patch.parse(args);
          if (session.draft.content.format !== 'markdown') return fail('invalid_arguments', 'none', '不转换旧 TipTap');
          validateSourcePatches(session.draft.content.source, patchArgs.patches);
          if (!markdownEditor(store)?.patch(patchArgs.patches)) return fail('app_unavailable', 'open_document', '当前 Markdown 编辑器不可用或插入换行格式不符');
          return { ...base, state: 'draft_applied', localVersion: session.localVersion, data: { saveStatus: store.getState().saveStatus } };
        }
        if (session.localVersion === session.committedVersion) return fail('invalid_arguments', 'read_state', '当前会话已保存；没有为新 operationId 创建写入');
        if (!saves.has(a.operationId) && retainedBytes + JSON.stringify(session.draft).length * 2 > 8 * 1024 * 1024)
          return fail('budget_exceeded', 'none', '固定保存快照超出当前连接预算');
        const fixed: SaveIntent = saves.get(a.operationId) ?? { id: note.id, draft: structuredClone(session.draft), revision: session.baseRevision, version: session.localVersion, operationId: a.operationId };
        if (!saves.has(a.operationId)) { saves.set(a.operationId, fixed); retainedBytes += JSON.stringify(fixed.draft).length * 2; }
        await s.saveExternal(a.operationId);
        const receipt = await repository.inspectSave(fixed);
        if (!receipt) return fail('unknown', 'query_operation', '尚未核实本次原操作回执，草稿仍保留；原请求重试先核对回执');
        return { ...base, state: 'committed', revision: receipt.revision,
          data: { receipt: { operationId: a.operationId, noteId: receipt.id, revision: receipt.revision }, saveStatus: store.getState().saveStatus } };
      } catch (error) {
        if (error instanceof RepositoryError && error.kind === 'conflict') return fail('version_conflict', 'read_state', '持久版本冲突；保留草稿');
        if (error instanceof Error && error.message === 'invalid_patch') return fail('invalid_arguments', 'correct_arguments', '补丁范围、重叠、Unicode 边界或原文前置条件无效');
        return fail(operationId ? 'unknown' : 'failed', operationId ? 'query_operation' : 'retry', '本次结果未核实；没有暴露正文或存储路径');
      }
    };
    const promise = tail.then(execute).then(result => {
      const checked = resultSchema.parse(result), entry = operationId && key !== 'operations_get' ? operations.get(operationId) : undefined;
      if (entry) entry.resumable = checked.state === 'awaiting_user' && key !== 'notes_markdown_copy' || checked.error?.code === 'ime_busy' || checked.error?.code === 'app_unavailable' || (checked.state === 'unknown' && ['notes_save', 'notes_create'].includes(key));
      return checked;
    }).finally(() => { queued--; });
    tail = promise.then(() => undefined, () => undefined);
    if (operationId && key !== 'operations_get') {
      if (!operations.has(operationId)) retainedBytes += canonical.length * 2;
      operations.set(operationId, { request: canonical, projectId: args.projectId, noteId: key === 'notes_create' ? operationId : noteId ?? null, promise, resumable: false });
    }
    return promise;
  };
  const pendingConfirmations = () => [...confirmations.entries()].map(([operationId, p]) => ({ operationId, noteId: p.request.originId, title: p.request.draft.title, expires: p.expires }));
  // This method is only held by the local connection UI. There is no MCP confirmation tool.
  const confirm = async (operationId: string, approve: boolean): Promise<ApplicationResult | null> => {
    const p = confirmations.get(operationId), entry = operations.get(operationId);
    if (!p || !entry) return null;
    const error = (code: NonNullable<ApplicationResult['error']>['code'], message: string): ApplicationResult => ({ ...p.result, state: 'failed', error: { code, message, retryable: false, next: 'none' } });
    const perform = async (): Promise<ApplicationResult> => {
      if (!approve) return { ...p.result, state: 'cancelled', error: null };
      const s = store.getState(), current = s.captureCopy(true);
      if (!allowed(p.request.projectId, 'create', p.request.originId) || authorize() !== p.grant || authorize()?.objects !== 'all') return error('permission_denied', '原授权已撤销或变化');
      if (Date.now() > p.expires || !current || s.session?.sessionId !== p.sessionId || s.session.localVersion !== p.localVersion ||
        current.originRevision !== p.request.originRevision || JSON.stringify(current.draft) !== JSON.stringify(p.request.draft))
        return error('version_conflict', '确认已过期或固定草稿已变化；未创建副本，请重新审阅');
      const ok = await s.copyDocument(p.request), note = store.getState().copyTask?.note;
      return ok && note ? { ...p.result, state: 'committed', noteId: note.id, revision: note.revision, error: null,
        data: { receipt: { operationId, noteId: note.id, revision: note.revision } } }
        : { ...p.result, state: 'unknown', error: { code: 'unknown', message: '副本结果未核实；在文件菜单重试原持久任务，原草稿保留。', retryable: true, next: 'query_operation' } };
    };
    confirmations.delete(operationId);
    // UI approval joins the same serialized queue and updates the original operation receipt.
    const promise = tail.then(perform).then(result => resultSchema.parse(result));
    tail = promise.then(() => undefined, () => undefined); entry.promise = promise;
    return promise;
  };
  return { run, pendingConfirmations, confirm };
}
