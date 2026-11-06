import { describe, expect, it, vi } from 'vitest';
import type { ExplorerRepository } from '../repositories/explorerRepository';
import { createViewWorkspaceStore } from './viewWorkspace';

describe('view flush', () => {
  it('starts every flusher, waits for pending work, and reports failures', async () => {
    const store = createViewWorkspaceStore({} as ExplorerRepository);
    let finish!: () => void;
    const pending = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const failed = vi.fn().mockRejectedValue(new Error('failed'));
    const later = vi.fn().mockResolvedValue(undefined);
    store.getState().registerFlush('pending', pending);
    store.getState().registerFlush('failed', failed);
    store.getState().registerFlush('later', later);
    let settled = false;
    const result = store.getState().flushPending().finally(() => { settled = true; });
    await vi.waitFor(() => expect(later).toHaveBeenCalledOnce());
    expect(pending).toHaveBeenCalledOnce(); expect(failed).toHaveBeenCalledOnce(); expect(settled).toBe(false);
    finish(); await expect(result).rejects.toThrow('View flush failed');
  });
});
