import type { WorkspaceStore } from '../state/workspace';
import { flushResourceAccess } from '../services/resourceResolver';

export interface CloseWindow {
  onCloseRequested(handler: (event: { preventDefault(): void }) => Promise<void>): Promise<() => void>;
  destroy(): Promise<void>;
}

export interface CloseStage {
  attempt: number;
  stage: string;
  state: 'start' | 'complete' | 'failed' | 'blocked' | 'duplicate';
  time: number;
}

// Bounded, data-free phase telemetry. No exception strings, note IDs or source.
// A missing end event identifies the still-pending phase without a timeout bypass.
export const closeStageEvent = 'mosaicmind:close-stage';

// Always prevent the API's implicit destroy: its rejected promise cannot be shown to the user.
export async function listenForWorkspaceClose(store: WorkspaceStore, window: CloseWindow, flushViews: () => Promise<void> = async () => undefined, flushBackups: () => Promise<boolean> = async () => true, flushMindmaps: () => Promise<boolean> = async () => true): Promise<() => void> {
  let closing = false;
  let attempt = 0;
  const trace = (stage: string, state: CloseStage['state']) => {
    if (typeof globalThis.dispatchEvent === 'function') globalThis.dispatchEvent(new CustomEvent<CloseStage>(closeStageEvent, { detail: { attempt, stage, state, time: performance.now() } }));
  };
  const protect = async (stage: string, operation: () => Promise<boolean | void>): Promise<boolean> => {
    trace(stage, 'start');
    try { const result = await operation(); trace(stage, result === false ? 'blocked' : 'complete'); return result !== false; }
    catch { trace(stage, 'failed'); return false; }
  };
  return window.onCloseRequested(async event => {
    event.preventDefault();
    if (closing) { trace('request', 'duplicate'); return; }
    attempt++;
    trace('request', 'start');
    closing = true;
    store.setState({ closing: true });
    try {
      if (store.getState().busy) {
        trace('navigation', 'start');
        await new Promise<void>(resolve => {
          const unsubscribe = store.subscribe(state => {
            if (!state.busy) { unsubscribe(); resolve(); }
          });
        });
        trace('navigation', 'complete');
      }
      const viewsSaved = await protect('views', flushViews);
      // Attach rejection handling immediately, even while independent flushes run.
      const bodySaving = protect('body', () => store.getState().save());
      const mindmapsSaving = protect('mindmaps', flushMindmaps);
      const backupsSaved = await protect('backups', flushBackups);
      const exportsSaved = await protect('exports', () => store.getState().documentExport.getState().flush());
      const resourcesSaved = await protect('resources', () => store.getState().resourceTasks.getState().flush());
      const accessSaved = await protect('resource-access', flushResourceAccess);
      const importsSaved = await protect('imports', () => store.getState().markdownImport.getState().flush());
      const assetsSaved = await protect('asset-imports', () => store.getState().flushAssetImports());
      const copiesSaved = await protect('copies', () => store.getState().flushCopies());
      const organizationSaved = await protect('organization', () => store.getState().flushOrganization());
      const bodySaved = await bodySaving;
      const mindmapsSaved = await mindmapsSaving;
      const checkpointSaved = await protect('checkpoint', () => store.getState().checkpointDraft());
      if (!checkpointSaved) store.setState({ error: '草稿检查点尚未落盘，已独立尝试保存正文；请重试检查点后再关闭。' });
      if (!viewsSaved) store.setState({ error: '视图保存失败，已尝试保存正文；窗口保持打开，请重试关闭。' });
      if (!organizationSaved) store.setState({ error: '整理信息保存失败，已尝试保存正文；窗口保持打开，请先重试整理再关闭。' });
      if (!importsSaved) store.setState({ error: 'Markdown 导入结果未确认，已停止后续文件并尝试保存正文；请核实导入结果后再关闭。' });
      if (!assetsSaved) store.setState({ error: '素材导入尚未结束，请查看逐文件结果后重试关闭；已独立尝试保存正文。' });
      if (!copiesSaved) store.setState({ error: '工作区副本结果未确认，请在文件菜单核实并重试原副本任务后再关闭；原草稿仍保留。' });
      if (!resourcesSaved) store.setState({ error: '资源任务结果未确认，已停止后续项并尝试保存正文；请核实资源结果后再关闭。' });
      if (!exportsSaved) store.setState({ error: '导出写入、发布结果或暂存清理未确认；已尝试保存正文，请核实原导出后再关闭。' });
      if (!backupsSaved) store.setState({ error: '文档备份恢复结果未知，已独立尝试保存正文；请核对原恢复的持久回执后关闭。' });
      if (!accessSaved) store.setState({ error: '资源访问授权释放失败，已尝试保存正文和检查点；窗口保持打开，请重试关闭。' });
      if (!bodySaved && !store.getState().error) store.setState({ error: '正文保存未确认；窗口保持打开，请核实保存状态后重试关闭。' });
      if (!mindmapsSaved) store.setState({ error: '独立导图有未确认保存、恢复草稿或文件任务；已独立尝试所有笔记和导图，请核实后重试关闭。' });
      if (mindmapsSaved && viewsSaved && organizationSaved && bodySaved && importsSaved && assetsSaved && copiesSaved && resourcesSaved && exportsSaved && checkpointSaved && backupsSaved && accessSaved) {
        const resources = store.getState().resourceTasks;
        trace('resource-cleanup', 'start');
        await resources.getState().dismiss();
        trace('resource-cleanup', resources.getState().phase === 'idle' ? 'complete' : 'blocked');
        if (resources.getState().phase === 'idle') {
          trace('destroy', 'start');
          await window.destroy();
          trace('destroy', 'complete');
        }
        else store.setState({error:'本批未提交资源清理或授权释放未完成；窗口保持打开，请重试关闭资源结果。'});
      } else trace('request', 'blocked');
    } catch {
      trace('request', 'failed');
      store.setState({ error: '窗口未能关闭，内容仍保留在窗口中。请再次尝试关闭；若持续失败，请检查桌面窗口权限。' });
    } finally {
      closing = false;
      store.setState({ closing: false });
    }
  });
}
