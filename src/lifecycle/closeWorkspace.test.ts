// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createWorkspaceStore } from '../state/workspace';
import { closeStageEvent, listenForWorkspaceClose, type CloseStage, type CloseWindow } from './closeWorkspace';

async function setup(flushViews?: () => Promise<void>, flushBackups?: () => Promise<boolean>, flushMindmaps?: () => Promise<boolean>) {
  const repository = { documentOrigin: vi.fn(), stageCopy: vi.fn(), pendingCopy: vi.fn(), resolveCopy: vi.fn(), copyDocument: vi.fn(), recordRecent: vi.fn(), recent: vi.fn(), clearRecent: vi.fn(), find: vi.fn(), inspectSave: vi.fn(), createRecoveryCopy: vi.fn(), inspectImport: vi.fn(), list: vi.fn(), listPage: vi.fn(), listFolders: vi.fn(), createFolder: vi.fn(), renameFolder: vi.fn(), deleteFolder: vi.fn(), getOrganization: vi.fn(), organize: vi.fn(), get: vi.fn(), create: vi.fn(), save: vi.fn(), setDeleted: vi.fn() };
  const store = createWorkspaceStore(repository);
  const save = vi.fn().mockResolvedValue(true);
  store.setState({ save });
  let handler!: Parameters<CloseWindow['onCloseRequested']>[0];
  const destroy = vi.fn().mockResolvedValue(undefined);
  const unlisten = vi.fn();
  const dispose = await listenForWorkspaceClose(store, {
    onCloseRequested: callback => { handler = callback; return Promise.resolve(unlisten); }, destroy,
  }, flushViews, flushBackups, flushMindmaps);
  const preventDefault = vi.fn();
  return { store, save, destroy, unlisten, dispose, preventDefault, close: () => handler({ preventDefault }) };
}

describe('desktop close protection', () => {
  it('starts independent protections while views are pending and rejects duplicate close', async () => {
    let finish!: () => void;
    const views = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const maps = vi.fn().mockResolvedValue(true);
    const context = await setup(views, undefined, maps);
    const imports = vi.spyOn(context.store.getState().markdownImport.getState(), 'flush');
    const checkpoint = vi.spyOn(context.store.getState(), 'checkpointDraft');
    const pending = context.close();
    await vi.waitFor(() => expect(checkpoint).toHaveBeenCalledOnce());
    expect(context.save).toHaveBeenCalledOnce(); expect(maps).toHaveBeenCalledOnce(); expect(imports).toHaveBeenCalledOnce();
    await context.close(); expect(views).toHaveBeenCalledOnce(); expect(context.destroy).not.toHaveBeenCalled();
    finish(); await pending; expect(context.destroy).toHaveBeenCalledOnce();
  });
  it('reports multiple failed protections together', async () => {
    const context = await setup(async () => { throw new Error('view'); });
    vi.spyOn(context.store.getState().documentExport.getState(), 'flush').mockResolvedValue(false);
    await context.close();
    expect(context.store.getState().error).toContain('视图保存失败');
    expect(context.store.getState().error).toContain('导出写入');
    expect(context.destroy).not.toHaveBeenCalled();
  });
  it.each(['backups', 'exports', 'resources', 'imports', 'copies', 'asset-imports', 'organization', 'mindmaps'])('starts other independent work while %s is pending', async stage => {
    let finish!: (value: boolean) => void;
    const held = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
    const backups = stage === 'backups' ? held : vi.fn().mockResolvedValue(true);
    const mindmaps = stage === 'mindmaps' ? held : vi.fn().mockResolvedValue(true);
    const context = await setup(undefined, backups, mindmaps);
    const targets = {
      exports: vi.spyOn(context.store.getState().documentExport.getState(), 'flush'),
      resources: vi.spyOn(context.store.getState().resourceTasks.getState(), 'flush'),
      imports: vi.spyOn(context.store.getState().markdownImport.getState(), 'flush'),
      copies: vi.spyOn(context.store.getState(), 'flushCopies'),
      'asset-imports': vi.spyOn(context.store.getState(), 'flushAssetImports'),
      organization: vi.spyOn(context.store.getState(), 'flushOrganization'),
    };
    if (stage in targets) targets[stage as keyof typeof targets].mockImplementation(held);
    const pending = context.close();
    await vi.waitFor(() => expect(held).toHaveBeenCalledOnce());
    expect(context.save).toHaveBeenCalledOnce(); expect(backups).toHaveBeenCalledOnce(); expect(mindmaps).toHaveBeenCalledOnce();
    for (const target of Object.values(targets)) expect(target).toHaveBeenCalledOnce();
    await context.close(); expect(held).toHaveBeenCalledOnce(); expect(context.destroy).not.toHaveBeenCalled();
    finish(false); await pending; expect(context.destroy).not.toHaveBeenCalled();
  });
  it('flushes notes and checkpoints even when independent mindmaps reject close', async () => {
    const maps=vi.fn().mockResolvedValue(false), context=await setup(undefined,undefined,maps);
    const checkpoint=vi.spyOn(context.store.getState(),'checkpointDraft');
    await context.close();expect(maps).toHaveBeenCalledOnce();expect(context.save).toHaveBeenCalledOnce();expect(checkpoint).toHaveBeenCalledOnce();expect(context.destroy).not.toHaveBeenCalled();expect(context.store.getState().error).toContain('独立导图');
    maps.mockResolvedValue(true);await context.close();expect(context.destroy).toHaveBeenCalledOnce();
  });
  it.each(['exports', 'resources', 'imports', 'copies', 'asset-imports', 'organization', 'body'])('continues all independent protections when %s throws and permits retry', async stage => {
    const context = await setup();
    const targets = {
      copies: vi.spyOn(context.store.getState(), 'flushCopies'),
      'asset-imports': vi.spyOn(context.store.getState(), 'flushAssetImports'),
      exports: vi.spyOn(context.store.getState().documentExport.getState(), 'flush'),
      resources: vi.spyOn(context.store.getState().resourceTasks.getState(), 'flush'),
      imports: vi.spyOn(context.store.getState().markdownImport.getState(), 'flush'),
      organization: vi.spyOn(context.store.getState(), 'flushOrganization'),
      body: context.save,
    };
    const checkpoint = vi.spyOn(context.store.getState(), 'checkpointDraft');
    targets[stage as keyof typeof targets].mockRejectedValueOnce(new Error('synthetic private message'));
    const events: CloseStage[] = [];
    const record = (event: Event) => events.push((event as CustomEvent<CloseStage>).detail);
    globalThis.addEventListener(closeStageEvent, record);
    try {
      await context.close();
      for (const target of Object.values(targets)) expect(target).toHaveBeenCalledOnce();
      expect(checkpoint).toHaveBeenCalledOnce(); expect(context.destroy).not.toHaveBeenCalled();
      expect(events).toContainEqual(expect.objectContaining({ stage, state: 'failed' }));
      expect(JSON.stringify(events)).not.toContain('private');
      await context.close(); expect(context.destroy).toHaveBeenCalledOnce();
    } finally { globalThis.removeEventListener(closeStageEvent, record); }
  });

  it('identifies a pending phase and duplicate request without bypassing it', async () => {
    let finish!: (value: boolean) => void;
    const context = await setup(undefined, () => new Promise(resolve => { finish = resolve; }));
    const events: CloseStage[] = [];
    const record = (event: Event) => events.push((event as CustomEvent<CloseStage>).detail);
    globalThis.addEventListener(closeStageEvent, record);
    try {
      const closing = context.close(); await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
      await context.close();
      expect(events).toContainEqual(expect.objectContaining({ stage: 'backups', state: 'start' }));
      expect(events).not.toContainEqual(expect.objectContaining({ stage: 'backups', state: 'complete' }));
      expect(events).toContainEqual(expect.objectContaining({ stage: 'request', state: 'duplicate' }));
      expect(context.destroy).not.toHaveBeenCalled(); finish(true); await closing;
      expect(events).toContainEqual(expect.objectContaining({ stage: 'checkpoint', state: 'complete' }));
    } finally { globalThis.removeEventListener(closeStageEvent, record); }
  });
  it.each(['unknown', 'unreadable'])('T12 keeps close blocked for %s while completing body, checkpoint and resource protection', async result => {
    const backup = vi.fn(async () => { if (result === 'unreadable') throw new Error('receipt unavailable'); return false; });
    const context = await setup(undefined, backup);
    const checkpoint = vi.spyOn(context.store.getState(), 'checkpointDraft');
    const resources = vi.spyOn(context.store.getState().resourceTasks.getState(), 'flush');
    await context.close();
    expect(context.save).toHaveBeenCalledOnce(); expect(checkpoint).toHaveBeenCalledOnce(); expect(resources).toHaveBeenCalledOnce();
    expect(context.destroy).not.toHaveBeenCalled(); expect(context.store.getState().error).toContain('备份恢复结果未知');
    backup.mockResolvedValue(true); await context.close(); expect(context.destroy).toHaveBeenCalledOnce();
  });
  it('T10 waits for checkpoint completion and independently attempts body and T8/T9 protection', async () => {
    const context = await setup(); let finish!: (ok: boolean) => void;
    const checkpoint = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; })); context.store.setState({ checkpointDraft: checkpoint });
    const resources = vi.spyOn(context.store.getState().resourceTasks.getState(), 'flush'), exports = vi.spyOn(context.store.getState().documentExport.getState(), 'flush');
    const closing = context.close(); await vi.waitFor(() => expect(checkpoint).toHaveBeenCalledOnce());
    expect(context.save).toHaveBeenCalledOnce(); expect(resources).toHaveBeenCalledOnce(); expect(exports).toHaveBeenCalledOnce(); expect(context.destroy).not.toHaveBeenCalled();
    finish(false); await closing; expect(context.destroy).not.toHaveBeenCalled(); expect(context.store.getState().error).toContain('检查点尚未落盘');
    context.store.setState({ checkpointDraft: async () => true }); await context.close(); expect(context.destroy).toHaveBeenCalledOnce();
  });
  it('T9 blocks window destruction on unknown export while still saving body and other tasks', async () => {
    const context = await setup();
    const exports = vi.spyOn(context.store.getState().documentExport.getState(), 'flush').mockResolvedValue(false);
    const resources = vi.spyOn(context.store.getState().resourceTasks.getState(), 'flush');
    await context.close(); expect(context.save).toHaveBeenCalledOnce(); expect(resources).toHaveBeenCalledOnce(); expect(context.destroy).not.toHaveBeenCalled(); expect(context.store.getState().error).toContain('导出写入');
    exports.mockResolvedValue(true); await context.close(); expect(context.destroy).toHaveBeenCalledOnce();
  });
  it('T8 waits for native/resource reconciliation while independently saving the body, T7 import and organization', async () => {
    const context = await setup(); let release!: (ok: boolean) => void;
    const flush = vi.spyOn(context.store.getState().resourceTasks.getState(), 'flush').mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const imports = vi.spyOn(context.store.getState().markdownImport.getState(), 'flush');
    const closing = context.close(); await vi.waitFor(() => expect(context.save).toHaveBeenCalledOnce()); expect(context.destroy).not.toHaveBeenCalled();
    release(false); await closing; expect(imports).toHaveBeenCalledOnce(); expect(context.store.getState().error).toContain('资源任务结果未确认'); expect(context.destroy).not.toHaveBeenCalled();
    flush.mockResolvedValue(true); await context.close(); expect(context.destroy).toHaveBeenCalledOnce();
  });
  it('waits for import reconciliation independently of body saving and blocks close on unknown results', async () => {
    const context = await setup(); let release!: (confirmed: boolean) => void;
    const pending = new Promise<boolean>(resolve => { release = resolve; });
    const flush = vi.spyOn(context.store.getState().markdownImport.getState(), 'flush').mockReturnValue(pending);
    const closing = context.close(); await vi.waitFor(() => expect(context.save).toHaveBeenCalledOnce()); expect(context.destroy).not.toHaveBeenCalled();
    release(false); await closing; expect(context.destroy).not.toHaveBeenCalled(); expect(context.store.getState().error).toContain('导入结果未确认');
    flush.mockResolvedValue(true); await context.close(); expect(context.destroy).toHaveBeenCalledOnce();
  });
  it('waits for independent organization writes while still flushing the body', async () => {
    const context = await setup();
    let release!: (value: boolean) => void;
    const organization = new Promise<boolean>(resolve => { release = resolve; });
    context.store.setState({ flushOrganization: () => organization });
    const pending = context.close();
    await vi.waitFor(() => expect(context.save).toHaveBeenCalledOnce());
    expect(context.destroy).not.toHaveBeenCalled();
    release(true); await pending;
    expect(context.destroy).toHaveBeenCalledOnce();
  });
  it('keeps the window open on organization failure but still attempts the body save', async () => {
    const context = await setup();
    context.store.setState({ flushOrganization: async () => false });
    await context.close();
    expect(context.save).toHaveBeenCalledOnce();
    expect(context.destroy).not.toHaveBeenCalled();
    expect(context.store.getState().error).toContain('整理信息保存失败');
  });
  it('attempts body saving even if view flushing fails and refuses to destroy the window', async () => {
    const views = vi.fn().mockRejectedValueOnce(new Error('view disk failure')).mockResolvedValue(undefined);
    const context = await setup(views);
    await context.close();
    expect(views).toHaveBeenCalledOnce();
    expect(context.save).toHaveBeenCalledOnce();
    expect(context.destroy).not.toHaveBeenCalled();
    expect(context.store.getState().error).toContain('视图保存失败');
    await context.close();
    expect(context.save).toHaveBeenCalledTimes(2);
    expect(context.destroy).toHaveBeenCalledOnce();
  });
  it('waits for saving, freezes editing and ignores duplicate close requests', async () => {
    const context = await setup();
    let release!: (ok: boolean) => void;
    context.save.mockImplementation(() => new Promise<boolean>(resolve => { release = resolve; }));
    const pending = context.close();
    expect(context.store.getState().closing).toBe(true);
    await context.close();
    expect(context.destroy).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(context.save).toHaveBeenCalledTimes(1));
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

  it('cleans owned unpublished resource files only after other saves succeed and holds close for cleanup failures', async () => {
    const context = await setup(); const tasks = context.store.getState().resourceTasks;
    const dismiss=vi.spyOn(tasks.getState(),'dismiss').mockImplementation(async()=>{tasks.setState({phase:'results'});});
    context.save.mockResolvedValueOnce(false); await context.close();expect(dismiss).not.toHaveBeenCalled();
    await context.close();expect(context.destroy).not.toHaveBeenCalled();expect(context.store.getState().error).toContain('未提交资源清理');
    dismiss.mockImplementation(async()=>{tasks.setState({phase:'idle'});});await context.close();expect(context.destroy).toHaveBeenCalledOnce();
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
