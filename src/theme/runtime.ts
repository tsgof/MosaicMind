import { coverageLimitations } from './roles';
import { createStore } from 'zustand/vanilla';
import type { markdownSettings } from '../editor/markdownSettings';
import { acquireThumbnail, type Thumbnail } from '../editor/glass/imageSamples';
import { chooseImageSeed, colorAlgorithm, createPalette, modeBase, navigationRailPalette, type ColorMode, type Seed, type Tokens } from './palette';

export interface ThemeResult { fingerprint: string; mode: ColorMode; seed: Seed; tokens: Tokens; algorithm: typeof colorAlgorithm }
export interface ForegroundDiagnostic { role: string; material: string; color: string; opacity: number; passed: number; total: number; threshold: number; tone: number }
export interface ThemeReport {
  status: 'idle' | 'computing' | 'ready' | 'error' | 'cancelled'; taskId: number; settingsVersion: number;
  result: ThemeResult | null; error: string | null; diagnostics: ForegroundDiagnostic[]; limitations: string[];
}
const runtimes = new WeakMap<typeof markdownSettings, ReturnType<typeof createRuntime>>();
export function imageThemeRuntime(settings: typeof markdownSettings) {
  let value = runtimes.get(settings); if (!value) { value = createRuntime(settings); runtimes.set(settings, value); } return value;
}
function sample(image: Thumbnail) {
  const source = document.createElement('canvas'); source.width = image.width; source.height = image.height;
  source.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(image.pixels), image.width, image.height), 0, 0);
  const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 48;
  const context = canvas.getContext('2d'); if (!context) throw Error('本机图像采样不可用');
  context.drawImage(source, 0, 0, 64, 48); return context.getImageData(0, 0, 64, 48).data;
}
async function fingerprint(image: Thumbnail) {
  const bytes = new Uint8Array(image.pixels.length + 8); bytes.set(image.pixels, 8);
  const view = new DataView(bytes.buffer); view.setUint32(0, image.width); view.setUint32(4, image.height);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(v => v.toString(16).padStart(2, '0')).join('');
}
function createRuntime(settings: typeof markdownSettings) {
  const report = createStore<ThemeReport>(() => ({ status: 'idle', taskId: 0, settingsVersion: 0, result: null, error: null, diagnostics: [], limitations: [] }));
  let generation = 0, users = 0, dispose = () => {}, release = () => {}, active = false, input = '';
  const cache = new Map<string, ThemeResult>(), originals = new Map<string, string>(), applied = new Map<string, string>();
  const restore = () => {
    const root = document.documentElement;
    for (const [key, color] of applied) if (root.style.getPropertyValue(key) === color) {
      const original = originals.get(key); if (original) root.style.setProperty(key, original); else root.style.removeProperty(key);
    }
    applied.clear(); originals.clear(); delete root.dataset.imageTheme;
  };
  const publish = (result: ThemeResult) => {
    const root = document.documentElement;
    for (const [name, color] of Object.entries({ ...result.tokens, ...navigationRailPalette(result.tokens) })) {
      const key = '--' + name; if (!originals.has(key)) originals.set(key, root.style.getPropertyValue(key));
      root.style.setProperty(key, color); applied.set(key, color);
    }
    root.dataset.imageTheme = colorAlgorithm;
  };
  const cancel = () => { generation++; release(); release = () => {}; report.setState({ status: 'cancelled', taskId: generation, error: null }); };
  const run = async () => {
    if (!active) return;
    const taskId = ++generation; release(); release = () => {};
    const state = settings.getState(), { backdrop, imageTheme } = state.value;
    const mode: ColorMode = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    const source = backdrop.kind === 'image' ? backdrop.image : null;
    if (!imageTheme.enabled || !source && !imageTheme.seed || (typeof matchMedia === 'function' && matchMedia('(forced-colors: active)').matches)) {
      restore(); report.setState({ status: 'idle', taskId, settingsVersion: state.version, result: null, error: null, diagnostics: [], limitations: [] }); return;
    }
    report.setState({ status: 'computing', taskId, settingsVersion: state.version, error: null });
    const lease = source ? acquireThumbnail(source) : null;
    release = () => lease?.release();
    try {
      const image = lease ? await lease.promise : null;
      if (taskId !== generation || !active) return;
      const hash = image ? await fingerprint(image) : 'theme';
      if (taskId !== generation || !active) return;
      const key = JSON.stringify([hash, mode, modeBase[mode], imageTheme.seed, colorAlgorithm]);
      let result = cache.get(key);
      if (!result) {
        const seed = chooseImageSeed(image ? sample(image) : [], mode, imageTheme.seed);
        if (!seed) throw Error('图片没有有效显示样本，请重试或选择主题色');
        result = { fingerprint: hash, mode, seed, tokens: createPalette(seed, mode), algorithm: colorAlgorithm };
        cache.set(key, result); if (cache.size > 8) cache.delete(cache.keys().next().value!);
      }
      if (taskId !== generation || !active) return;
      publish(result);
      report.setState({ status: 'ready', taskId, settingsVersion: state.version, result, error: null, diagnostics: [], limitations: [...coverageLimitations] });
    } catch (reason) {
      if (taskId === generation && active) report.setState({ status: 'error', error: reason instanceof Error ? reason.message : String(reason) });
    } finally { lease?.release(); }
  };
  return { report, retry: () => { void run(); }, cancel,
    mount() {
      users++;
      if (users === 1) {
        active = true;
        const update = () => {
          const { imageTheme, backdrop } = settings.getState().value;
          const next = JSON.stringify([imageTheme, backdrop.kind, backdrop.image, document.documentElement.dataset.theme]);
          if (next !== input) { input = next; void run(); }
        };
        const unsubscribe = settings.subscribe(update), observer = new MutationObserver(update), forced = typeof matchMedia === 'function' ? matchMedia('(forced-colors: active)') : null;
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        forced?.addEventListener('change', run); void settings.getState().load().then(update); update();
        dispose = () => { active = false; generation++; unsubscribe(); observer.disconnect(); forced?.removeEventListener('change', run); release(); restore(); cache.clear(); input = ''; };
      }
      let closed = false;
      return () => { if (closed) return; closed = true; if (--users === 0) dispose(); };
    },
  };
}
