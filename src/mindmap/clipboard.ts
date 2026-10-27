import { applyCommand, uid, copyBranch, previewMove, topSelection, type Branch, type MindmapDocument } from './domain';
import { z } from 'zod';
import { branchText, checkClipboardText, parseOutlineText, type BranchTextFormat } from './outlineText';
import type { MindmapSession, MindmapWorkspace } from './workspace';
type Transfer =
  | { kind: 'copy'; branch: Branch }
  | { kind: 'cut'; snapshot: MindmapDocument; sessionId: string; version: number; ids: string[] };
/** Application-local transfer. Cut is deferred until one atomic same-map move at paste. */
export class MindmapClipboard {
  private value: Transfer | null = null;
  copy(d: MindmapDocument, ids: string[]) {
    const branch = copyBranch(d, ids);
    this.value = { kind: 'copy', branch };
    return branch;
  }
  cut(s: MindmapSession) {
    const ids = topSelection(s.document, s.view.selection);
    if (!ids.length || ids.includes(s.document.rootId)) return false;
    this.value = { kind: 'cut', snapshot: s.document, sessionId: s.sessionId, version: s.version, ids };
    return true;
  }
  canPaste(s: MindmapSession, parentId: string | undefined): true | string {
    if (!parentId) return '请选择一个粘贴父主题';
    const value = this.value;
    if (!value) return '请先复制或剪切分支';
    if (value.kind === 'copy') return true;
    if (value.snapshot.id !== s.document.id || value.sessionId !== s.sessionId)
      return '应用内剪切仅支持原导图；跨图请使用复制';
    if (value.snapshot !== s.document || value.version !== s.version)
      return '剪切后内容已变化，请重新剪切；源分支仍保留';
    return previewMove(s.document, value.ids, parentId, 'child') ? true : '不能粘贴到自身或后代';
  }
  paste(workspace: MindmapWorkspace, parentId: string) {
    const s = workspace.get(),
      value = this.value;
    if (!s || !value || this.canPaste(s, parentId) !== true) return false;
    if (value.kind === 'copy') return workspace.command({ type: 'paste', branch: value.branch, parentId });
    const command = previewMove(s.document, value.ids, parentId, 'child');
    if (!command || !workspace.moveFromSnapshot(value.snapshot, command)) return false;
    this.value = null;
    workspace.select(value.ids);
    return true;
  }
}

export const clipboardRecordSchema = z.strictObject({
  text: z.string(),
  token: z.string().nullable(),
  sequence: z.number().int().min(0).max(0xffffffff),
});
export type ClipboardRecord = z.infer<typeof clipboardRecordSchema>;
export interface SystemClipboardPort {
  read(): Promise<ClipboardRecord>;
  write(text: string, token: string): Promise<ClipboardRecord>;
}
interface ClipboardTarget {
  snapshot: MindmapDocument;
  sessionId: string;
  version: number;
  parentId: string;
}
export interface ClipboardPastePlan extends ClipboardTarget {
  kind: 'text' | 'copy' | 'move' | 'crossCopy';
  branch: Branch;
  text: string;
  blankLines: number;
  commit(workspace: MindmapWorkspace): void;
}
function assertTarget(workspace: MindmapWorkspace, target: ClipboardTarget) {
  const s = workspace.get();
  if (
    !s ||
    s.document !== target.snapshot ||
    s.sessionId !== target.sessionId ||
    s.version !== target.version ||
    !workspace.canEdit() ||
    s.edit ||
    s.view.selection.length !== 1 ||
    s.view.selection[0] !== target.parentId
  )
    throw Error('粘贴目标会话或内容已变化，请重新粘贴；原图保留。');
}
/** OS text/sequence/opaque marker must all match before an in-memory structure wins. */
export class SystemMindmapClipboard {
  private cached: {
    record: ClipboardRecord;
    local: MindmapClipboard;
    branch: Branch;
    source: MindmapSession;
    cut: boolean;
  } | null = null;
  private operation = 0;
  private writing: Promise<unknown> = Promise.resolve();
  constructor(private readonly port: SystemClipboardPort) {}
  async write(source: MindmapSession, format: BranchTextFormat = 'plain', cut = false) {
    const operation = ++this.operation,
      local = new MindmapClipboard();
    if (source.composing || source.edit || (cut && source.deletedAt))
      throw Error('请先完成主题编辑，不能复制未确认的主题。');
    if (cut && !local.cut(source)) throw Error('请选择可剪切分支，中心主题不能剪切。');
    const branch = cut
      ? copyBranch(source.document, source.view.selection)
      : local.copy(source.document, source.view.selection);
    if (!branch.topics.length) throw Error('请先选择主题。');
    const text = branchText(branch, format).replace(/\n/g, '\r\n'),
      token = uid();
    checkClipboardText(text);
    const job = this.writing.catch(() => undefined).then(() => this.port.write(text, token));
    this.writing = job;
    const record = clipboardRecordSchema.parse(await job);
    if (operation !== this.operation) throw Error('剪贴板操作已被更新的操作替代，请重新复制。');
    if (record.text !== text || record.token !== token || !record.sequence)
      throw Error('系统剪贴板写入未确认；源分支保留。');
    this.cached = { record, local, branch, source, cut };
    return branch;
  }
  async prepare(workspace: MindmapWorkspace, parentId: string): Promise<ClipboardPastePlan> {
    const s = workspace.get();
    if (!s) throw Error('请先打开导图。');
    const target: ClipboardTarget = { snapshot: s.document, sessionId: s.sessionId, version: s.version, parentId };
    assertTarget(workspace, target);
    if (!s.document.topics.some((t) => t.id === parentId)) throw Error('粘贴父主题已不存在。');
    await this.writing.catch(() => undefined);
    const record = clipboardRecordSchema.parse(await this.port.read());
    checkClipboardText(record.text);
    assertTarget(workspace, target);
    const cached = this.cached;
    const matches =
      cached &&
      record.sequence !== 0 &&
      record.sequence === cached.record.sequence &&
      record.token === cached.record.token &&
      record.text === cached.record.text;
    let branch: Branch,
      blankLines = 0,
      kind: ClipboardPastePlan['kind'] = 'text';
    if (matches) {
      branch = structuredClone(cached.branch);
      if (cached.cut) {
        const source = workspace.get(cached.source.document.id);
        if (
          !source ||
          source.sessionId !== cached.source.sessionId ||
          source.version !== cached.source.version ||
          source.document !== cached.source.document ||
          source.edit ||
          source.composing ||
          source.deletedAt
        )
          throw Error('剪切来源会话或版本已变化，请重新剪切；源分支未删除。');
        kind = source.document.id === s.document.id ? 'move' : 'crossCopy';
        if (kind === 'move') {
          const allowed = cached.local.canPaste(s, parentId);
          if (allowed !== true) throw Error(allowed);
        }
      } else kind = 'copy';
    } else {
      const parsed = parseOutlineText(record.text);
      branch = parsed.branch;
      blankLines = parsed.blankLines;
    }
    // Preflight total target node/depth/byte limits and relationship invariants before preview/commit.
    if (kind !== 'move') applyCommand(s.document, { type: 'paste', branch, parentId });
    const plan: ClipboardPastePlan = {
      ...target,
      kind,
      branch,
      text: record.text,
      blankLines,
      commit: (workspace) => {
        assertTarget(workspace, target);
        if (cached?.cut && (kind === 'move' || kind === 'crossCopy')) {
          const source = workspace.get(cached.source.document.id);
          if (
            !source ||
            source.sessionId !== cached.source.sessionId ||
            source.version !== cached.source.version ||
            source.document !== cached.source.document ||
            source.edit ||
            source.composing ||
            source.deletedAt
          )
            throw Error('剪切来源会话或版本已变化，请重新剪切；源分支未删除。');
        }
        if (kind === 'move') {
          if (!cached || !cached.local.paste(workspace, parentId))
            throw Error(workspace.get()?.error ?? '剪切来源已变化，未移动。');
          // Consume the cut. Re-pasting the remaining OS text imports a new tree with confirmation.
          if (this.cached === cached) this.cached = null;
        } else if (!workspace.command({ type: 'paste', branch, parentId }))
          throw Error(workspace.get()?.error ?? '粘贴未完成；原图保留。');
      },
    };
    return plan;
  }
}
