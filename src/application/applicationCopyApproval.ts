import type { WorkspaceStore } from '../state/workspace';
import type { ApplicationScope, Grant } from './applicationScope';
import type { OperationControl, Runtime } from './applicationRuntime';
import type { OperationRepository } from './operationRepository';
import { documentCopySchema, type DocumentCopy } from '../domain/documentFiles';
import { framedHash } from '../services/historyHash';
import { resultSchema, type ApplicationResult } from './contracts';

export function createCopyApproval(store: WorkspaceStore, scope: ApplicationScope, runtime: Runtime, ledger?: OperationRepository) {
  const { authorize, allowed } = scope;
  const confirmations = new Map<string, { request: DocumentCopy; expires: number; sessionId: string; localVersion: number; originHash: string; grant: Grant; result: ApplicationResult }>();
  const originHash = () => {
    const s = store.getState().session;
    return s ? framedHash('mosaicmind.confirmation.origin.v1', s.draft.title, JSON.stringify(s.draft.content), s.draft.projectId ?? '') : '';
  };
  const pendingConfirmations = () => [...confirmations.entries()].filter(([, p]) => authorize() === p.grant && allowed(p.request.projectId, 'create', p.request.originId)).map(([operationId, p]) => ({ operationId, noteId: p.request.originId, title: p.request.draft.title, expires: p.expires }));
  // This method is only held by the local connection UI. There is no MCP confirmation tool.
  const confirm = async (operationId: string, approve: boolean): Promise<ApplicationResult | null> => {
    const p = confirmations.get(operationId);
    if (!p) return null;
    const error = (code: NonNullable<ApplicationResult['error']>['code'], message: string): ApplicationResult => ({ ...p.result, state: 'failed', error: { code, message, retryable: false, next: 'none' } });
    let submitted = false;
    let live: OperationControl;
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
  return { confirmations, originHash, pendingConfirmations, confirm };
}

export type CopyApproval = ReturnType<typeof createCopyApproval>;
