import { createStore } from 'zustand/vanilla';
import { z } from 'zod';
import { isTauri } from '@tauri-apps/api/core';
import Database from '@tauri-apps/plugin-sql';
import { SettingsStore } from '../infrastructure/settings';

export const markdownSettingsKey = 'markdown.editor.appearance.v1';
export const appearanceSchema = z.object({
  font: z.enum(['mono', 'sans', 'serif']).catch('mono'), fontSize: z.number().int().min(12).max(28).catch(15),
  wrap: z.boolean().catch(true), width: z.number().int().min(480).max(1200).catch(800),
  split: z.number().int().min(30).max(70).catch(50), sync: z.boolean().catch(true),
  inputMode: z.enum(['auto', 'standard', 'compatible']).catch('auto'),
  tabMovesFocus: z.boolean().catch(false),
  tabOnList: z.enum(['demote', 'indent']).catch('demote'),
  indentSize: z.number().int().min(1).max(8).catch(2),
  indentSpaces: z.boolean().catch(true),
});
export type MarkdownAppearance = z.infer<typeof appearanceSchema>;

/** Tab / 缩进使用的缩进串（空格或制表符）。 */
export function indentString(value: MarkdownAppearance): string {
  return value.indentSpaces ? ' '.repeat(value.indentSize) : '\t';
}
export const defaultAppearance = appearanceSchema.parse({});
export const editorFonts = { mono: 'Consolas, "Microsoft YaHei", monospace', sans: '"Segoe UI", "Microsoft YaHei", sans-serif', serif: 'Georgia, "SimSun", serif' };
interface Persistence { get<T>(key: string): Promise<T | null>; set(key: string, value: unknown): Promise<void> }
interface AppearanceState {
  value: MarkdownAppearance; status: 'loading' | 'saved' | 'saving' | 'error'; error: string | null;
  load(): Promise<void>; change(patch: Partial<MarkdownAppearance>): Promise<void>; retry(): Promise<void>;
  flush(): Promise<void>;
}
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export function createMarkdownSettings(open: () => Promise<Persistence>) {
  let persistence: Promise<Persistence> | null = null, loading: Promise<void> | null = null, revision = 0;
  let queue = Promise.resolve();
  const backend = () => persistence ??= open().catch(error => { persistence = null; throw error; });
  return createStore<AppearanceState>((set, get) => {
    const persist = () => {
      const version = revision, value = get().value;
      set({ status: 'saving', error: null });
      const task = queue.then(async () => {
        try { await (await backend()).set(markdownSettingsKey, value); if (revision === version) set({ status: 'saved', error: null }); }
        catch (error) { if (revision === version) set({ status: 'error', error: `外观设置保存失败：${message(error)}。当前显示已应用，重启可能丢失；正文保存不受影响。` }); }
      });
      queue = task;
      return task;
    };
    return { value: defaultAppearance, status: 'loading', error: null, flush: () => queue,
      load() {
        if (loading) return loading;
        const version = revision;
        loading = (async () => {
          try {
            const raw = await (await backend()).get<unknown>(markdownSettingsKey);
            const valid = appearanceSchema.safeParse(raw ?? {});
            if (revision === version) set({ value: valid.success ? valid.data : defaultAppearance, status: 'saved', error: null });
          } catch (error) { if (revision === version) set({ status: 'error', error: `外观设置读取失败，已使用默认值：${message(error)}` }); loading = null; }
        })();
        return loading;
      },
      change(patch) { revision++; set({ value: appearanceSchema.parse({ ...get().value, ...patch }) }); return persist(); },
      retry() { revision++; return persist(); },
    };
  });
}
export const markdownSettings = createMarkdownSettings(async () => {
  if (!isTauri()) throw new Error('桌面设置存储不可用');
  return new SettingsStore(await Database.load('sqlite:mosaicmind.db'));
});
