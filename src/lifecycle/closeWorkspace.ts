import { flushExternalMarkdown } from '../services/externalMarkdown';
import type { WorkspaceStore } from '../state/workspace';
import { flushResourceAccess } from '../services/resourceResolver';
import { pendingDocumentEdit } from '../editor/pendingDocumentEdits';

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
      const externalSaving = protect('external-markdown', flushExternalMarkdown);
      const viewsSaving = protect('views', flushViews);
      const bodySaving = protect('body', () => store.getState().save());
      const mindmapsSaving = protect('mindmaps', flushMindmaps);
      const backupsSaving = protect('backups', flushBackups);
      const exportsSaving = protect('exports', () => store.getState().documentExport.getState().flush());
      const resourcesSaving = protect('resources', () => store.getState().resourceTasks.getState().flush());
      const importsSaving = protect('imports', () => store.getState().markdownImport.getState().flush());
      const assetsSaving = protect('asset-imports', () => store.getState().flushAssetImports());
      const copiesSaving = protect('copies', () => store.getState().flushCopies());
      const organizationSaving = protect('organization', () => store.getState().flushOrganization());
      const checkpointSaving = bodySaving.then(() => protect('checkpoint', () => store.getState().checkpointDraft()));
      const accessSaving = Promise.all([exportsSaving, resourcesSaving, importsSaving, assetsSaving, copiesSaving]).then(() => protect('resource-access', flushResourceAccess));
      const [externalSaved, viewsSaved, bodySaved, mindmapsSaved, backupsSaved, exportsSaved, resourcesSaved, importsSaved, assetsSaved, copiesSaved, organizationSaved, checkpointSaved, accessSaved] = await Promise.all([
        externalSaving, viewsSaving, bodySaving, mindmapsSaving, backupsSaving, exportsSaving, resourcesSaving, importsSaving, assetsSaving, copiesSaving, organizationSaving, checkpointSaving, accessSaving,
      ]);
      const errors: string[] = [];
      if (!externalSaved) errors.push('外部 Markdown 草稿或正在进行的操作未核实；窗口保持打开。');
      const pending = pendingDocumentEdit(store.getState().session);
      if (pending) errors.push(pending);
      if (!checkpointSaved) errors.push('草稿检查点尚未落盘，已独立尝试保存正文；请重试检查点后再关闭。');
      if (!viewsSaved) errors.push('视图保存失败，已尝试保存正文；窗口保持打开，请重试关闭。');
      if (!organizationSaved) errors.push('整理信息保存失败，已尝试保存正文；窗口保持打开，请先重试整理再关闭。');
      if (!importsSaved) errors.push('Markdown 导入结果未确认，已停止后续文件并尝试保存正文；请核实导入结果后再关闭。');
      if (!assetsSaved) errors.push('素材导入尚未结束，请查看逐文件结果后重试关闭；已独立尝试保存正文。');
      if (!copiesSaved) errors.push('工作区副本结果未确认，请在文件菜单核实并重试原副本任务后再关闭；原草稿仍保留。');
      if (!resourcesSaved) errors.push('资源任务结果未确认，已停止后续项并尝试保存正文；请核实资源结果后再关闭。');
      if (!exportsSaved) errors.push('导出写入、发布结果或暂存清理未确认；已尝试保存正文，请核实原导出后再关闭。');
      if (!backupsSaved) errors.push('文档备份恢复结果未知，已独立尝试保存正文；请核对原恢复的持久回执后关闭。');
      if (!accessSaved) errors.push('资源访问授权释放失败，已尝试保存正文和检查点；窗口保持打开，请重试关闭。');
      if (!bodySaved) errors.push(store.getState().error || '正文保存未确认；窗口保持打开，请核实保存状态后重试关闭。');
      if (!mindmapsSaved) errors.push('独立导图有未确认保存、恢复草稿或文件任务；已独立尝试所有笔记和导图，请核实后重试关闭。');
      if (errors.length) store.setState({ error: errors.join('\n') });
      if (externalSaved && mindmapsSaved && viewsSaved && organizationSaved && bodySaved && importsSaved && assetsSaved && copiesSaved && resourcesSaved && exportsSaved && checkpointSaved && backupsSaved && accessSaved) {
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
