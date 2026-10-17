import { describe, expect, it, vi } from 'vitest';
import { managedImageLease, type ManagedImage } from './resourceResolver';

const sample: ManagedImage = { bytes: [1, 2, 3], mime: 'image/png', name: '图片.png' };
describe('managed image URL ownership', () => {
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
