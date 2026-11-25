import type { MindmapWorkspace } from '../mindmap/workspace';
import type { NoteRepository } from '../repositories/noteRepository';
import type { ApplicationScope, Grant } from './applicationScope';
import type { Runtime } from './applicationRuntime';
import type { ApplicationFailure, CommandProject } from './applicationResult';
import type { OperationRecord, OperationRepository } from './operationRepository';
import { publishSourceExport } from './sourceExport';
import { requests, resultSchema, type ApplicationResult } from './contracts';

export function createExportApproval(
  repository: NoteRepository, maps: MindmapWorkspace | undefined, scope: ApplicationScope, runtime: Runtime,
  ledger: OperationRepository | undefined, queryOperation: (projectId: string | null, operationId: string) => Promise<ApplicationResult>,
) {
  const { authorize, allowed, mapAllowed, visible, currentScope } = scope;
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
  async function prepare(args: CommandProject, context: {
    record: OperationRecord | null;
    onRecord: (record: OperationRecord) => void;
    ledger: OperationRepository;
    isMap: boolean;
    base: ApplicationResult;
    fail: ApplicationFailure;
  }): Promise<ApplicationResult> {
    let { record } = context;
    const { onRecord, ledger, isMap, base, fail } = context;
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
    onRecord(record);
    await ledger.put(record);
    rememberExport(record);
    return { ...base, object: a.object, noteId: a.object.kind === 'note' ? a.object.id : null, revision: a.expectedRevision,
      state: 'awaiting_user', error: { code: 'confirmation_required', next: 'query_operation', retryable: true, message: '请在应用连接面板确认固定已保存快照导出并选择新文件目标；不覆盖已有文件。' }, data: {} };
  }

  const confirmExport = async (operationId: string): Promise<ApplicationResult | null> => {
    const approval = exportApprovals.get(operationId);
    if (!approval || authorize() !== approval) return null;
    const job = runtime.tail.then(async () => {
      let r = await ledger?.get(operationId);
      if (!r || r.command !== 'documents_export_source' || !visible(r, 'export') || !visible(r, 'read') || !await currentScope(r)) return null;
      if (r.phase === 'settled') return r.result;
      if (!r.recovery?.exportSnapshot || r.recovery.exportStarted && !exportRuns.has(operationId)) return queryOperation(r.projectId, operationId);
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
  return { prepare, rememberExport, confirmExport, pendingExports, forgetExport: (id: string) => exportApprovals.delete(id) };
}

export type ExportApproval = ReturnType<typeof createExportApproval>;
