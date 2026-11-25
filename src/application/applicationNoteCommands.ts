import type { MindmapWorkspace } from '../mindmap/workspace';
import type { NoteRepository } from '../repositories/noteRepository';
import type { WorkspaceStore } from '../state/workspace';
import { markdownContent } from '../domain/noteContent';
import type { SaveIntent } from '../domain/draftRecovery';
import { documentCopySchema } from '../domain/documentFiles';
import { framedHash } from '../services/historyHash';
import type { CopyApproval } from './applicationCopyApproval';
import type { ApplicationScope, Grant } from './applicationScope';
import type { OperationControl } from './applicationRuntime';
import type { ApplicationFailure, CommandPermission, CommandProject } from './applicationResult';
import type { OperationRecord, OperationRepository } from './operationRepository';
import { markdownEditor } from './editorPort';
import { sourceBoundary, validateSourcePatches } from './markdownPatch';
import { requests, type ApplicationResult, type CommandName } from './contracts';

export async function executeNoteCommand(key: CommandName, args: CommandProject, context: {
  ledger: OperationRepository;
  record: OperationRecord | null;
  onRecord: (record: OperationRecord) => void;
  operationId: string | null;
  noteId: string | undefined;
  store: WorkspaceStore;
  repository: NoteRepository;
  maps: MindmapWorkspace | undefined;
  navigate: ((kind: 'note') => void) | undefined;
  scope: ApplicationScope;
  copyApproval: CopyApproval;
  saves: Map<string, SaveIntent>;
  base: ApplicationResult;
  fail: ApplicationFailure;
  cancelled: () => ApplicationResult;
  control: OperationControl;
  permit: CommandPermission;
  owner: string;
  mutating: boolean;
  admittedGrant: Grant | null;
}): Promise<ApplicationResult> {
  let { record } = context;
  const { ledger, onRecord, operationId, noteId, store, repository, maps, navigate, scope, copyApproval,
    saves, base, fail, cancelled, control, permit, owner, mutating, admittedGrant } = context;
  const { authorize, allowed, principal } = scope;
  const { confirmations, originHash } = copyApproval;
  const { controller } = control;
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
    if (record) { const next = { ...record, recovery: { command: 'notes_markdown_copy' as const, args, copy: structuredClone(copy), expires: Date.now() + 300000, generation: authorize()?.generation ?? authorize()!.clientId, originSnapshotHash: originalHash, snapshotHash: framedHash('mosaicmind.confirmation.v1', JSON.stringify(documentCopySchema.parse(copy).draft)) } }; await ledger.put(next); record = next; onRecord(next); }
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
  if (record?.recovery) { const next = { ...record, recovery: { ...record.recovery, save: fixed, originCreatedAt: note.createdAt } }; await ledger.put(next); onRecord(next); }
  if (!permit() || principal() !== owner || mutating && authorize() !== admittedGrant) return fail('permission_denied', 'authorize', '授权已变化');
  if (controller.signal.aborted) return cancelled();
  control.started = true;
  await s.saveExternal(a.operationId, fixed, () => authorize() === admittedGrant && allowed(a.projectId, 'save', a.noteId));
  const receipt = await repository.inspectSave(fixed);
  if (!receipt) return fail('unknown', 'query_operation', '尚未核实本次原操作回执，草稿仍保留；原请求重试先核对回执');
  return { ...base, state: 'committed', revision: receipt.revision,
    data: { receipt: { operationId: a.operationId, noteId: receipt.id, revision: receipt.revision }, saveStatus: store.getState().saveStatus } };
}
