import type { WorkspaceStore } from '../state/workspace';

export interface CloseWindow {
  onCloseRequested(handler: (event: { preventDefault(): void }) => Promise<void>): Promise<() => void>;
  destroy(): Promise<void>;
}

// Always prevent the API's implicit destroy: its rejected promise cannot be shown to the user.
export async function listenForWorkspaceClose(store: WorkspaceStore, window: CloseWindow, flushViews: () => Promise<void> = async () => undefined): Promise<() => void> {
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
      await flushViews();
      if (await store.getState().save()) await window.destroy();
    } catch {
      store.setState({ error: '窗口未能关闭，内容仍保留在窗口中。请再次尝试关闭；若持续失败，请检查桌面窗口权限。' });
    } finally {
      closing = false;
      store.setState({ closing: false });
    }
  });
}
