// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { createMarkdownSettings } from '../editor/markdownSettings';
import { imageThemeRuntime } from './runtime';
import type { Thumbnail } from '../editor/glass/imageSamples';

const thumbnail = vi.hoisted(() => ({ acquire: vi.fn() }));
vi.mock('../editor/glass/imageSamples', () => ({ acquireThumbnail: thumbnail.acquire }));
beforeEach(() => {
  document.documentElement.dataset.theme = 'light'; document.documentElement.removeAttribute('style');
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('ImageData', class { data: Uint8ClampedArray; constructor(data: Uint8ClampedArray) { this.data = data; } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ putImageData() {}, drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray([220, 30, 40, 255]) }) } as unknown as CanvasRenderingContext2D);
});
const create = async () => {
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => {} })); await settings.getState().load();
  return { settings, runtime: imageThemeRuntime(settings) };
};
it('keeps the pending new image across mode/option changes and rejects stale decode completions', async () => {
  const jobs: { resolve: (v: Thumbnail) => void; release: ReturnType<typeof vi.fn> }[] = [];
  thumbnail.acquire.mockImplementation(() => { let resolve!: (v: Thumbnail) => void; const promise = new Promise<Thumbnail>(r => { resolve = r; }); const release = vi.fn(); jobs.push({ resolve, release }); return { promise, release }; });
  const { settings, runtime } = await create(), unmount = runtime.mount();
  const change = (image: string) => settings.getState().change({ backdrop: { ...settings.getState().value.backdrop, kind: 'image', image } });
  await change('data:image/png;base64,AAAA'); await change('data:image/png;base64,BBBB');
  await settings.getState().change({ imageTheme: { enabled: true, seed: '#00ff00' } });
  document.documentElement.dataset.theme = 'dark'; await vi.waitFor(() => expect(jobs.length).toBe(4));
  const decoded = { width: 1, height: 1, aspect: 1, pixels: new Uint8ClampedArray([220, 30, 40, 255]) };
  jobs.at(-1)!.resolve(decoded); await vi.waitFor(() => expect(runtime.report.getState().status).toBe('ready'));
  expect(runtime.report.getState().result).toMatchObject({ mode: 'dark', seed: { seed: '#00ff00' } });
  const latest = runtime.report.getState().result;
  jobs.slice(0, -1).forEach(j => j.resolve(decoded)); await Promise.resolve(); expect(runtime.report.getState().result).toBe(latest);
  expect(jobs[0]!.release).toHaveBeenCalled(); unmount(); expect(document.documentElement.style.getPropertyValue('--accent')).toBe('');
});
it('cancels a pending decode, keeps confirmed colors, retries failures and restores baseline when disabled', async () => {
  const { settings, runtime } = await create(), unmount = runtime.mount();
  await settings.getState().change({ imageTheme: { enabled: true, seed: '#663399' } });
  await vi.waitFor(() => expect(runtime.report.getState().status).toBe('ready'));
  const result = runtime.report.getState().result;
  const root = document.documentElement;
  expect(root.style.getPropertyValue('--quick-rail-light-ink')).toMatch(/^#[\da-f]{6}$/i);
  expect(result?.tokens).not.toHaveProperty('quick-rail-light-ink');
  let fail!: (reason: Error) => void; const release = vi.fn();
  thumbnail.acquire.mockReturnValue({ promise: new Promise((_, reject) => { fail = reject; }), release });
  await settings.getState().change({ backdrop: { ...settings.getState().value.backdrop, kind: 'image', image: 'data:image/png;base64,AAAA' } });
  runtime.cancel(); fail(Error('decode')); await Promise.resolve();
  expect(runtime.report.getState()).toMatchObject({ status: 'cancelled', result }); expect(release).toHaveBeenCalled();
  thumbnail.acquire.mockReturnValue({ promise: Promise.reject(Error('bad image')), release }); runtime.retry();
  await vi.waitFor(() => expect(runtime.report.getState().status).toBe('error'));
  await settings.getState().change({ imageTheme: { enabled: false, seed: null } });
  expect(root.style.getPropertyValue('--quick-rail-light-ink')).toBe('');
  expect(runtime.report.getState().status).toBe('idle'); expect(document.documentElement.style.getPropertyValue('--accent')).toBe(''); unmount();
});
