import { describe, expect, it, vi } from 'vitest';
import { createManagedImageCache, managedImageLease, type ManagedImage } from './resourceResolver';

const sample: ManagedImage = { bytes: [1, 2, 3], mime: 'image/png', name: '图片.png' };
describe('managed image URL ownership', () => {
  it('shares authorized bytes within a document, leases URLs, and clears pinned entries after the last release', async () => {
    const ports = { read: vi.fn(async () => sample), create: vi.fn(() => 'blob:shared'), revoke: vi.fn() };
    const cache = createManagedImageCache(ports), a = vi.fn(), b = vi.fn();
    const one = cache.lease('n', 'r', a, vi.fn()), two = cache.lease('n', 'r', b, vi.fn());
    await vi.waitFor(() => expect(b).toHaveBeenCalled()); expect(ports.read).toHaveBeenCalledOnce(); expect(ports.create).toHaveBeenCalledOnce();
    one(); expect(ports.revoke).not.toHaveBeenCalled(); two(); expect(ports.revoke).toHaveBeenCalledOnce();
    const again = cache.lease('n', 'r', vi.fn(), vi.fn()); expect(ports.read).toHaveBeenCalledOnce();
    cache.clear('n'); expect(cache.diagnostics().entries).toBe(1); again(); expect(cache.diagnostics()).toMatchObject({ entries: 0, leases: 0, created: 2, revoked: 2 });
  });
  it('bounds in-flight reads with byte reservations and never allocates URLs for abandoned work', async () => {
    const resolves: ((image: ManagedImage) => void)[] = [];
    const ports = { read: vi.fn(() => new Promise<ManagedImage>(resolve => resolves.push(resolve))), create: vi.fn(() => 'blob:late'), revoke: vi.fn() };
    const cache = createManagedImageCache(ports), failed = vi.fn();
    const releases = Array.from({ length: 5 }, (_, i) => cache.lease('n', String(i), vi.fn(), failed));
    await Promise.resolve(); expect(failed).toHaveBeenCalledWith(expect.stringContaining('缓存已满'));
    expect(cache.diagnostics()).toMatchObject({ entries: 4, bytes: 32 * 1024 * 1024, pending: 4 });
    releases.forEach(release => release()); resolves.forEach(resolve => resolve(sample)); await Promise.resolve(); await Promise.resolve();
    expect(ports.create).not.toHaveBeenCalled(); expect(cache.diagnostics().entries).toBe(0);
  });
  it('evicts idle bytes at the item bound and does not share another document authorization', async () => {
    const ports = { read: vi.fn(async () => sample), create: vi.fn(() => 'blob:x'), revoke: vi.fn() };
    const cache = createManagedImageCache(ports, { entries: 1, bytes: 32 * 1024 * 1024, idleMs: 30_000 }), ready = vi.fn();
    const first = cache.lease('one', 'r', ready, vi.fn()); await vi.waitFor(() => expect(ready).toHaveBeenCalled()); first();
    const second = cache.lease('two', 'r', ready, vi.fn()); await vi.waitFor(() => expect(ports.read).toHaveBeenCalledTimes(2));
    expect(ports.read).toHaveBeenLastCalledWith('two', 'r'); expect(cache.diagnostics().entries).toBe(1); second(); cache.clear();
    expect(cache.diagnostics().entries).toBe(0);
  });
  it('creates a typed Blob after an authorized read and revokes exactly once', async () => {
    const ports = { read: vi.fn(async () => sample), create: vi.fn(() => 'blob:managed'), revoke: vi.fn() };
    const ready = vi.fn(), failed = vi.fn(); const dispose = managedImageLease('note', 'resource', ready, failed, ports);
    await vi.waitFor(() => expect(ready).toHaveBeenCalledWith('blob:managed', sample.name));
    expect(ports.create.mock.calls[0]).toBeDefined(); dispose(); dispose(); expect(ports.revoke).toHaveBeenCalledExactlyOnceWith('blob:managed'); expect(failed).not.toHaveBeenCalled();
  });
  it('does not allocate or publish an object URL after a document switch', async () => {
    let resolve!: (image: ManagedImage) => void;
    const ports = { read: () => new Promise<ManagedImage>(done => { resolve = done; }), create: vi.fn(() => 'blob:late'), revoke: vi.fn() };
    const ready = vi.fn(), failed = vi.fn(); const dispose = managedImageLease('old', 'resource', ready, failed, ports); dispose(); resolve(sample);
    await Promise.resolve(); expect(ports.create).not.toHaveBeenCalled(); expect(ready).not.toHaveBeenCalled(); expect(failed).not.toHaveBeenCalled();
  });
  it('discards late failures and reports a current missing resource without an empty success', async () => {
    let reject!: (error: Error) => void;
    const ports = { read: () => new Promise<ManagedImage>((_done, fail) => { reject = fail; }), create: vi.fn(() => 'blob:invalid'), revoke: vi.fn() };
    const failed = vi.fn(); const dispose = managedImageLease('old', 'resource', vi.fn(), failed, ports); dispose(); reject(new Error('late'));
    await Promise.resolve(); await Promise.resolve(); expect(failed).not.toHaveBeenCalled();
    managedImageLease('current', 'resource', vi.fn(), failed, { ...ports, read: async () => { throw new Error('missing'); } });
    await vi.waitFor(() => expect(failed).toHaveBeenCalledWith('missing')); expect(ports.create).not.toHaveBeenCalled();
  });
  it.each(['image/svg+xml', 'text/html', 'application/octet-stream'])('refuses %s before creating an URL', async mime => {
    const ports = { read: async () => ({ ...sample, mime }), create: vi.fn(() => 'blob:invalid'), revoke: vi.fn() }; const failed = vi.fn();
    managedImageLease('n', 'r', vi.fn(), failed, ports); await vi.waitFor(() => expect(failed).toHaveBeenCalled()); expect(ports.create).not.toHaveBeenCalled();
  });
});
