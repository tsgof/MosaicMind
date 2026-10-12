import { describe, expect, it, vi } from 'vitest';
import { createWorkspaceStore } from '../state/workspace';
import { listenForWorkspaceClose, type CloseWindow } from './closeWorkspace';

async function setup() {
  const repository = { list: vi.fn(), get: vi.fn(), create: vi.fn(), save: vi.fn(), setDeleted: vi.fn() };
  const store = createWorkspaceStore(repository);
  const save = vi.fn().mockResolvedValue(true);
  store.setState({ save });
  let handler!: Parameters<CloseWindow['onCloseRequested']>[0];
  const destroy = vi.fn().mockResolvedValue(undefined);
  const unlisten = vi.fn();
  const dispose = await listenForWorkspaceClose(store, {
    onCloseRequested: callback => { handler = callback; return Promise.resolve(unlisten); }, destroy,
  });
  const preventDefault = vi.fn();
  return { store, save, destroy, unlisten, dispose, preventDefault, close: () => handler({ preventDefault }) };
}

describe('desktop close protection', () => {
  it('waits for saving, freezes editing and ignores duplicate close requests', async () => {
    const context = await setup();
    let release!: (ok: boolean) => void;
    context.save.mockImplementation(() => new Promise<boolean>(resolve => { release = resolve; }));
    const pending = context.close();
    expect(context.store.getState().closing).toBe(true);
    await context.close();
    expect(context.destroy).not.toHaveBeenCalled();
    expect(context.save).toHaveBeenCalledTimes(1);
    release(true);
    await pending;
    expect(context.destroy).toHaveBeenCalledTimes(1);
    expect(context.preventDefault).toHaveBeenCalledTimes(2);
    context.dispose();
    expect(context.unlisten).toHaveBeenCalledOnce();
  });

  it('waits for an in-flight navigation before saving and closing', async () => {
    const context = await setup();
    context.store.setState({ busy: true });
    const pending = context.close();
    expect(context.save).not.toHaveBeenCalled();
    context.store.setState({ busy: false });
    await pending;
    expect(context.save).toHaveBeenCalledOnce();
    expect(context.destroy).toHaveBeenCalledOnce();
  });

  it('keeps the window open on failed save and allows another attempt', async () => {
    const context = await setup();
    context.save.mockResolvedValueOnce(false);
    await context.close();
    expect(context.destroy).not.toHaveBeenCalled();
    expect(context.store.getState().closing).toBe(false);
    await context.close();
    expect(context.destroy).toHaveBeenCalledOnce();
  });

  it('shows destroy failures and propagates listener registration failures', async () => {
    const context = await setup();
    context.destroy.mockRejectedValueOnce(new Error('ACL'));
    await context.close();
    expect(context.store.getState().error).toContain('窗口未能关闭');
    expect(context.store.getState().closing).toBe(false);
    await expect(listenForWorkspaceClose(context.store, {
      onCloseRequested: () => Promise.reject(new Error('registration')), destroy: context.destroy,
    })).rejects.toThrow('registration');
  });
});
