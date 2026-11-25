import { markdownContent } from '../domain/noteContent';
import type { MindmapWorkspace } from '../mindmap/workspace';
import type { NoteReceiptIntent, NoteRepository } from '../repositories/noteRepository';
import type { WorkspaceStore } from '../state/workspace';
import { documentCopySchema } from '../domain/documentFiles';
import { framedHash } from '../services/historyHash';
import type { CopyApproval } from './applicationCopyApproval';
import type { ExportApproval } from './applicationExportApproval';
import type { ApplicationScope, Grant } from './applicationScope';
import type { Runtime } from './applicationRuntime';
import type { ApplicationFailure, CommandPermission, CommandProject } from './applicationResult';
import type { OperationRecord, OperationRepository } from './operationRepository';
import { recoveredIntent } from './mindmapCommands';
import { requests, type ApplicationResult, type CommandName } from './contracts';

export async function executeOperationCommand(key: CommandName, args: CommandProject, context: {
  ledger: OperationRepository;
  runtime: Runtime;
  scope: ApplicationScope;
  repository: NoteRepository;
  store: WorkspaceStore;
  maps: MindmapWorkspace | undefined;
  copyApproval: CopyApproval;
  exportApproval: ExportApproval;
  base: ApplicationResult;
  fail: ApplicationFailure;
  permit: CommandPermission;
  owner: string;
  admittedGrant: Grant | null;
  onObserved: (record: OperationRecord) => void;
}): Promise<ApplicationResult> {
  const { ledger, runtime, scope, repository, store, maps, copyApproval, exportApproval,
    base, fail, permit, owner, admittedGrant, onObserved } = context;
  const { authorize, allowed, mapAllowed, principal, visible, currentScope } = scope;
  const { confirmations, originHash } = copyApproval;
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
    onObserved(r);
    base.correlationId = r.correlationId ?? r.result?.correlationId ?? base.correlationId;
    if (key === 'operations_get' && runtime.controls.has(a.operationId) && r.phase !== 'settled') return {
      ...base, ...(r.object ? { object: r.object } : {}), noteId: r.noteId, data: { operationPhase: r.phase }, state: 'queried' };
    if (key === 'operations_cancel') {
      if (!visible(r, 'edit')) return fail('permission_denied', 'authorize', '取消需要原对象编辑授权');
      const live = runtime.controls.get(a.operationId);
      if (live?.started || r.phase === 'running') return r.result?.state === 'committed' ? r.result : fail('unknown', 'query_operation', '任务已进入不可取消步骤；请核实原结果');
      if (r.phase === 'settled') return r.result ?? fail('unknown', 'query_operation', '原结果不可核实');
      const result: ApplicationResult = { ...base, state: 'cancelled', error: null };
      await ledger.put({ ...r, phase: 'settled', result, recovery: null }); confirmations.delete(a.operationId); exportApproval.forgetExport(a.operationId);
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
      const receipt = await repository.inspectNoteReceipt?.(r.operationId, () => noteReceiptIntent(r));
      if (receipt) {
        if (!allowed(a.projectId, 'read', receipt.noteId)) return fail('not_visible', 'none', '原操作不可见');
        const result: ApplicationResult = { ...(r.result ?? base), state: 'committed', noteId: receipt.noteId, revision: receipt.revision, error: null,
          data: { receipt: { operationId: a.operationId, noteId: receipt.noteId, revision: receipt.revision } } };
        await ledger.put({ ...r, phase: 'settled', result, recovery: null }); return result;
      }
    }
    if (r.command === 'documents_export_source' && r.recovery?.exportSnapshot && r.phase === 'awaiting_user') exportApproval.rememberExport(r);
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
  throw new Error('Unexpected operation command');
}

function noteReceiptIntent(record: OperationRecord): NoteReceiptIntent | null {
  const recovery = record.recovery;
  if (!recovery) return null;
  if (recovery.save) return { kind: 'save', request: recovery.save };
  if (record.command === 'notes_create') {
    const args = requests.notes_create.parse(recovery.args);
    return { kind: 'create', id: args.operationId,
      draft: { projectId: args.projectId, title: args.title, content: markdownContent(args.source) } };
  }
  return recovery.copy ? { kind: 'copy', request: recovery.copy } : null;
}
