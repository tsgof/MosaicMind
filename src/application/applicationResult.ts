import type { MindmapWorkspace } from '../mindmap/workspace';
import type { NoteRepository } from '../repositories/noteRepository';
import type { ApplicationScope, Grant } from './applicationScope';
import { commandRegistry, resultSchema, type Action, type ApplicationResult, type CommandName } from './contracts';
import type { OperationRecord, OperationRepository } from './operationRepository';
import type { OperationControl } from './applicationRuntime';

type ResultError = NonNullable<ApplicationResult['error']>;
export type ApplicationFailure = (code: ResultError['code'], next: ResultError['next'], message: string) => ApplicationResult;
export type CommandProject = { projectId: string | null };
export type CommandPermission = (action?: Action) => boolean;

export async function finishApplicationResult(result: ApplicationResult, context: {
  key: CommandName;
  args: CommandProject;
  operationId: string | null;
  record: OperationRecord | null;
  observed: OperationRecord | null;
  ledger: OperationRepository | undefined;
  scope: ApplicationScope;
  repository: NoteRepository;
  maps: MindmapWorkspace | undefined;
  action: Action;
  owner: string;
  admittedGrant: Grant | null;
  mutating: boolean;
  control: OperationControl;
  permit: CommandPermission;
  fail: ApplicationFailure;
  cancelled: () => ApplicationResult;
}): Promise<ApplicationResult> {
  const { key, args, operationId, record, observed, ledger, scope, repository, maps, action,
    owner, admittedGrant, mutating, control, permit, fail, cancelled } = context;
  const { authorize, principal, allowed, mapAllowed, currentScope, visible, mapMetadata } = scope;
  const { controller } = control;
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
}
