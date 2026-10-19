import type { WorkspaceStore } from '../state/workspace';
import { flushResourceAccess } from '../services/resourceResolver';

export interface CloseWindow {
  onCloseRequested(handler: (event: { preventDefault(): void }) => Promise<void>): Promise<() => void>;
  destroy(): Promise<void>;
}

// Always prevent the API's implicit destroy: its rejected promise cannot be shown to the user.
export async function listenForWorkspaceClose(store: WorkspaceStore, window: CloseWindow, flushViews: () => Promise<void> = async () => undefined, flushBackups: () => Promise<boolean> = async () => true): Promise<() => void> {
  let closing = false;
  return window.onCloseRequested(async event => {
    event.preventDefault();
    if (closing) return;
    closing = true;
    store.setState({ closing: true });
    try {
      if (store.getState().busy) {
        await new Promise<void>(resolve => {
          const unsubscribe = store.subscribe(state => {
            if (!state.busy) { unsubscribe(); resolve(); }
          });
        });
      }
      let viewsSaved = true;
      try { await flushViews(); }
      catch { viewsSaved = false; }
      const bodySaving = store.getState().save();
      let backupsSaved = false;
      try { backupsSaved = await flushBackups(); } catch { /* Still finish the independent body/checkpoint protection below. */ }
      const exportsSaved = await store.getState().documentExport.getState().flush();
      const resourcesSaved = await store.getState().resourceTasks.getState().flush();
      await flushResourceAccess();
      const importsSaved = await store.getState().markdownImport.getState().flush();
      const organizationSaved = await store.getState().flushOrganization();
      const bodySaved = await bodySaving;
      const checkpointSaved = await store.getState().checkpointDraft();
      if (!checkpointSaved) store.setState({ error: '草稿检查点尚未落盘，已独立尝试保存正文；请重试检查点后再关闭。' });
      if (!viewsSaved) store.setState({ error: '视图保存失败，已尝试保存正文；窗口保持打开，请重试关闭。' });
      if (!organizationSaved) store.setState({ error: '整理信息保存失败，已尝试保存正文；窗口保持打开，请先重试整理再关闭。' });
      if (!importsSaved) store.setState({ error: 'Markdown 导入结果未确认，已停止后续文件并尝试保存正文；请核实导入结果后再关闭。' });
      if (!resourcesSaved) store.setState({ error: '资源任务结果未确认，已停止后续项并尝试保存正文；请核实资源结果后再关闭。' });
      if (!exportsSaved) store.setState({ error: '导出写入、发布结果或暂存清理未确认；已尝试保存正文，请核实原导出后再关闭。' });
      if (!backupsSaved) store.setState({ error: '文档备份恢复结果未知，已独立尝试保存正文；请核对原恢复的持久回执后关闭。' });
      if (viewsSaved && organizationSaved && bodySaved && importsSaved && resourcesSaved && exportsSaved && checkpointSaved && backupsSaved) {
        const resources = store.getState().resourceTasks;
        await resources.getState().dismiss();
        if (resources.getState().phase === 'idle') await window.destroy();
        else store.setState({error:'本批未提交资源清理或授权释放未完成；窗口保持打开，请重试关闭资源结果。'});
      }
    } catch {
      store.setState({ error: '窗口未能关闭，内容仍保留在窗口中。请再次尝试关闭；若持续失败，请检查桌面窗口权限。' });
    } finally {
      closing = false;
      store.setState({ closing: false });
    }
  });
}
