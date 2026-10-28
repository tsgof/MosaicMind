import { createStore } from 'zustand/vanilla';
import { uid } from './domain';
import { makeIntent, type VersionList, type VersionSnapshot } from './repository';
import type { MindmapWorkspace } from './workspace';

export interface HistoryPreview extends VersionSnapshot {
  token: string;
  sessionId: string;
  localVersion: number;
}
interface State {
  operationId: string | null;
  open: boolean;
  mapId: string | null;
  sessionId: string | null;
  phase: 'idle' | 'loading' | 'ready' | 'restoring' | 'error';
  list: VersionList | null;
  preview: HistoryPreview | null;
  confirmation: string | null;
  error: string | null;
  notice: string;
}
const initial = (): State => ({
  operationId: null,
  open: false,
  mapId: null,
  sessionId: null,
  phase: 'idle',
  list: null,
  preview: null,
  confirmation: null,
  error: null,
  notice: '',
});
export class MindmapVersionHistory {
  readonly store = createStore<State>(initial);
  private sequence = 0;
  private unsubscribe: () => void;
  constructor(private workspace: MindmapWorkspace) {
    this.unsubscribe = workspace.store.subscribe((state, previous) => {
      const h = this.store.getState();
      if (state.activeId !== previous.activeId || state.closing) this.close();
      else if (h.preview) {
        const s = workspace.get();
        if (
          !s ||
          s.version !== h.preview.localVersion ||
          s.revision !== h.preview.currentRevision ||
          s.edit ||
          s.composing
        )
          this.store.setState({ confirmation: null });
      }
    });
  }
  close() {
    this.sequence++;
    this.store.setState(initial());
  }
  cancel() {
    if (this.store.getState().phase === 'restoring') return;
    this.sequence++;
    this.store.setState({ phase: 'idle', confirmation: null, notice: '已取消读取；当前草稿未变更。' });
  }
  async open() {
    if (this.store.getState().phase === 'restoring') return false;
    const s = this.workspace.get();
    if (!s || s.composing || this.workspace.store.getState().closing) return false;
    const request = ++this.sequence;
    this.store.setState({ ...initial(), open: true, mapId: s.document.id, sessionId: s.sessionId, phase: 'loading' });
    try {
      const list = await this.workspace.repository.versions(s.document.id);
      if (request !== this.sequence) return false;
      if (list.mapId !== s.document.id) throw Error('stale_preview：列表身份不符');
      this.store.setState({ phase: 'ready', list });
      return true;
    } catch (e) {
      return this.fail(request, e);
    }
  }
  async preview(revision: number) {
    const h = this.store.getState(),
      s = this.workspace.get();
    if (!h.open || !h.list || h.phase === 'restoring' || !s || s.sessionId !== h.sessionId) return false;
    const request = ++this.sequence;
    this.store.setState({ phase: 'loading', preview: null, confirmation: null, error: null, notice: '' });
    try {
      const result = await this.workspace.repository.version(s.document.id, revision, h.list.currentRevision);
      if (request !== this.sequence) return false;
      if (
        result.mapId !== s.document.id ||
        result.document.id !== s.document.id ||
        result.revision !== revision ||
        result.currentRevision !== h.list.currentRevision
      )
        throw Error('stale_preview：预览身份不符');
      this.store.setState({
        phase: 'ready',
        preview: { ...structuredClone(result), token: uid(), sessionId: s.sessionId, localVersion: s.version },
      });
      return true;
    } catch (e) {
      return this.fail(request, e);
    }
  }
  restoreBlock() {
    const h = this.store.getState(),
      p = h.preview,
      s = this.workspace.get();
    if (this.workspace.store.getState().closing) return '工作区正在关闭。';
    if (
      !s ||
      !p ||
      !h.open ||
      h.phase !== 'ready' ||
      s.sessionId !== p.sessionId ||
      s.document.id !== p.mapId ||
      s.version !== p.localVersion ||
      s.revision !== p.currentRevision
    )
      return '预览已过期，请重新读取版本。';
    if (
      s.phase !== 'saved' ||
      this.workspace.isSaving(s.document.id) ||
      s.pending ||
      s.version !== s.savedVersion ||
      s.edit ||
      s.composing ||
      s.deletedAt
    )
      return '请先保存草稿并解决正在保存、结果未知、冲突或恢复待确认状态，再重新预览。';
    return null;
  }
  requestRestore(token: string) {
    if (this.restoreBlock() || this.store.getState().preview?.token !== token) return null;
    const confirmation = uid();
    this.store.setState({ confirmation });
    return confirmation;
  }
  dismissConfirmation() {
    this.store.setState({ confirmation: null });
  }
  async confirm(confirmation: string) {
    const h = this.store.getState(),
      p = h.preview,
      s = this.workspace.get();
    if (!p || !s || !confirmation || h.confirmation !== confirmation || this.restoreBlock()) return false;
    const request = ++this.sequence;
    this.store.setState({ phase: 'restoring', confirmation: null, error: null });
    try {
      const intent = await makeIntent({
        operationId: uid(),
        mapId: p.mapId,
        sessionId: s.sessionId,
        localVersion: s.version + 1,
        expectedRevision: s.revision,
        kind: 'history',
        sourceRevision: p.revision,
        snapshot: p.document,
      });
      // Hashing yields: an edit, switch, close or save in the meantime invalidates consent.
      if (request !== this.sequence || this.workspace.get() !== s) {
        if (request === this.sequence)
          this.store.setState({ phase: 'ready', error: 'stale_preview：确认期间会话已变化，请重新预览。' });
        return false;
      }
      this.store.setState({ operationId: intent.value.operationId });
      const ok = await this.workspace.restoreVersion(intent);
      if (request === this.sequence)
        this.store.setState({
          phase: 'ready',
          preview: null,
          list: null,
          notice: ok
            ? '已恢复为新版本，原历史按保留规则保存。'
            : '恢复结果待核实；请在保存状态中重试原请求，勿另建恢复任务。',
        });
      return ok;
    } catch (e) {
      return this.fail(request, e);
    }
  }
  private fail(request: number, e: unknown) {
    if (request === this.sequence)
      this.store.setState({ phase: 'error', error: e instanceof Error ? e.message : String(e) });
    return false;
  }
  dispose() {
    this.close();
    this.unsubscribe();
  }
}
