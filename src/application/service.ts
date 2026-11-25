import { executeMindmap } from './mindmapCommands';
import type { MindmapWorkspace } from '../mindmap/workspace';
import type { OperationRecord } from './operationRepository';
import { RepositoryError } from '../domain/notes';
import type { SaveIntent } from '../domain/draftRecovery';
import type { NoteRepository } from '../repositories/noteRepository';
import type { WorkspaceStore } from '../state/workspace';
import { framedHash } from '../services/historyHash';
import { actions, requests, resultSchema, type Action, type ApplicationResult, type CommandName } from './contracts';
import { createApplicationScope, type Grant } from './applicationScope';
import { applicationRuntime } from './applicationRuntime';
import { createCopyApproval } from './applicationCopyApproval';
import { createExportApproval } from './applicationExportApproval';
import { executeOperationCommand } from './applicationOperationCommands';
import { executeNoteCommand } from './applicationNoteCommands';
import { finishApplicationResult } from './applicationResult';

export type { Grant } from './applicationScope';

export function createApplicationService(repository: NoteRepository, store: WorkspaceStore, authorize: () => Grant | null, maps?: MindmapWorkspace, navigate?: (kind: 'note' | 'mindmap') => void) {
  const runtime = applicationRuntime(store);
  const ledger = repository.operations;
  const scope = createApplicationScope(authorize, repository, maps);
  const { principal, allowed, mapAllowed, visible, currentScope } = scope;
  const copyApproval = createCopyApproval(store, scope, runtime, ledger);
  const exportApproval = createExportApproval(repository, maps, scope, runtime, ledger,
    (projectId, operationId) => run('operations_get', { projectId, operationId }));
  const saves = new Map<string, SaveIntent>();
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
    const projectArgs = { ...args, projectId: args.projectId };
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
        if (key.startsWith('operations_')) {
          return await executeOperationCommand(key, projectArgs, { ledger, runtime, scope, repository, store, maps,
            copyApproval, exportApproval, base, fail, permit, owner, admittedGrant, onObserved: entry => { observed = entry; } });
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
          if (record.command === 'documents_export_source' && record.result?.state === 'awaiting_user') { exportApproval.rememberExport(record); return record.result; }
          if (record.command === 'documents_export_source' && record.recovery?.exportStarted) return record.result ?? fail('unknown', 'query_operation', '原文件目标授权待核实，不重新选择路径');
          if (record.recovery?.save) saves.set(operationId, record.recovery.save);
          if (!fresh && ['notes_patch', 'mindmaps_edit'].includes(record.command) && record.phase === 'running') { control.started = true; return fail('unknown', 'query_operation', '补丁可能已应用；不重放不确定编辑'); }
          if (!fresh && record.command === 'notes_markdown_copy' && record.result?.state === 'awaiting_user') return record.result;
          if (controller.signal.aborted) return cancelled();
          record = { ...record, phase: 'running' }; await ledger.put(record);
        }
        if (controller.signal.aborted) return cancelled();
        if (!permit() || principal() !== owner || mutating && authorize() !== admittedGrant) return fail('permission_denied', 'authorize', '授权已变化');
        const onRecord = (entry: OperationRecord) => { record = entry; };
        if (key === 'documents_export_source') {
          return await exportApproval.prepare(projectArgs, { record, onRecord, ledger, isMap, base, fail });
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
        return await executeNoteCommand(key, projectArgs, { ledger, record, onRecord, operationId, noteId, store, repository, maps,
          navigate, scope, copyApproval, saves, base, fail, cancelled, control, permit, owner, mutating, admittedGrant });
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
    const promise = (query ? Promise.resolve() : runtime.tail).then(execute).then(result =>
      finishApplicationResult(result, { key, args: projectArgs, operationId, record, observed, ledger, scope, repository, maps,
        action, owner, admittedGrant, mutating, control, permit, fail, cancelled }),
    ).catch(() => fail(operationId ? 'unknown' : 'failed', operationId ? 'query_operation' : 'retry', '应用结果校验或执行未核实；写入可能已完成，请查询原 operationId')).finally(() => {
      runtime.queued--; signal?.removeEventListener('abort', abort);
      if (operationId && runtime.controls.get(operationId) === control) runtime.controls.delete(operationId);
      if (operationId) saves.delete(operationId);
    });
    if (!query) runtime.tail = promise.then(() => undefined, () => undefined);
    return promise;
  };
  const retry = async (projectId: string | null, operationId: string) => {
    const r = await ledger?.get(operationId);
    if (!r || !visible(r) || r.projectId !== projectId || !r.recovery || r.phase === 'settled' && !r.result?.error?.retryable) return run('operations_get', { projectId, operationId });
    if (r.command === 'notes_markdown_copy' || r.command === 'documents_export_source' && !!r.recovery.exportSnapshot) return run('operations_get', { projectId, operationId });
    return run(r.command, r.recovery.args);
  };
  const cancel = async (projectId: string | null, operationId: string) => {
    const entry = await ledger?.get(operationId);
    if (!entry || !visible(entry, 'edit') || !visible(entry) || entry.projectId !== projectId) return run('operations_cancel', { projectId, operationId });
    const c = runtime.controls.get(operationId);
    if (c && c.principal === principal() && c.projectId === projectId && !c.started) c.controller.abort();
    return run('operations_cancel', { projectId, operationId });
  };
  return { run, retry, cancel, pendingConfirmations: copyApproval.pendingConfirmations, confirm: copyApproval.confirm,
    pendingExports: exportApproval.pendingExports, confirmExport: exportApproval.confirmExport };
}
