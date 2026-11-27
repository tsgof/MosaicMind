import { writingShortcutsSchema } from './markdownShortcutSettings';
import { codeAppearanceSchema, defaultCodeAppearance } from './markdownCodeAppearance';
import { imageThemeSchema, defaultImageTheme } from '../theme/settings';
import { createStore } from 'zustand/vanilla';
import { z } from 'zod';
import { isTauri } from '@tauri-apps/api/core';
import Database from '@tauri-apps/plugin-sql';
import { SettingsStore, settingsJsonByteLimit } from '../infrastructure/settings';
import { backdropImageByteLimit, backdropSchema, hexColorSchema } from './markdownBackdrop';
import { readingPlateSchema } from './markdownReadingPlate';
import { textHaloSchema } from './markdownTextHalo';
import { glassClaritySchema } from './markdownGlassClarity';
import { migrateReadingEnhancement, materialReadingEnhancementSchema, adjustableGrainKernelSchema } from './markdownReadingEnhancement';

import { defaultEditorPlate, editorPlateSchema } from './markdownEditorPlate';

export const markdownSettingsKey = 'markdown.editor.appearance.v1';
const appearanceFields = z.object({
  font: z.enum(['mono', 'sans', 'serif']).catch('mono'), fontSize: z.number().int().min(12).max(28).catch(15),
  wrap: z.boolean().catch(true), width: z.number().int().min(480).max(1200).catch(800),
  split: z.number().int().min(30).max(70).catch(50), sync: z.boolean().catch(true),
  inputMode: z.enum(['auto', 'standard', 'compatible']).catch('auto'),
  tabMovesFocus: z.boolean().catch(false),
  tabOnList: z.enum(['demote', 'indent']).catch('demote'),
  indentSize: z.number().int().min(1).max(8).catch(2),
  indentSpaces: z.boolean().catch(true),
  codeLineNumbers: z.boolean().catch(false),
  codeAppearance: codeAppearanceSchema.catch(defaultCodeAppearance),
  previewHeadingNumbers: z.boolean().catch(false),
  quickNavigation: z.boolean().catch(true),
  quickNavigationStyle: z.enum(['branch', 'classic']).catch('branch'),
  typewriter: z.boolean().catch(false),
  writingShortcuts: writingShortcutsSchema,
  writingShortcutsEnabled: z.boolean().catch(true),
  focusWritingLine: z.boolean().catch(false),
  editorPlate: editorPlateSchema.catch(defaultEditorPlate),
  backdrop: backdropSchema.catch(() => backdropSchema.parse({})),
  readingPlate: readingPlateSchema.catch(() => readingPlateSchema.parse({})),
  textHalo: textHaloSchema.catch(() => textHaloSchema.parse({})),
  glassClarity: glassClaritySchema,
  imageTheme: imageThemeSchema.catch(defaultImageTheme),
  grainKernel: adjustableGrainKernelSchema.catch(3),
  readingEnhancement: materialReadingEnhancementSchema.optional(),
  recentColors: z.array(hexColorSchema).max(8).catch([]),
  textColor: hexColorSchema.nullable().catch(null),
});
export const readingPresetSchema = z.enum(['light', 'dark']);
const presetRestoreSchema = appearanceFields.pick({ backdrop: true, textColor: true, fontSize: true, width: true, readingEnhancement: true })
  .required().extend({ readingEnhancement: materialReadingEnhancementSchema });
export const appearanceSchema = appearanceFields.extend({ readingPreset: z.object({
  kind: readingPresetSchema, restore: presetRestoreSchema,
}).nullable().catch(null) }).transform(value => ({ ...value, readingEnhancement: migrateReadingEnhancement(value) }));
export type MarkdownAppearance = z.infer<typeof appearanceSchema>;

/** Leave room for both images without recompressing the user's restore snapshot. */
export function appearanceBackdropImageBudget(value: MarkdownAppearance) {
  const retained = value.readingPreset?.restore.backdrop.image?.length ?? 0;
  return Math.min(backdropImageByteLimit, settingsJsonByteLimit - retained - 8_000);
}

/** Tab / 缩进使用的缩进串（空格或制表符）。 */
export function indentString(value: Pick<MarkdownAppearance, 'indentSpaces' | 'indentSize'>): string {
  return value.indentSpaces ? ' '.repeat(value.indentSize) : '\t';
}
export const defaultAppearance = appearanceSchema.parse({});
export const editorFonts = { mono: 'Consolas, "Microsoft YaHei", monospace', sans: '"Segoe UI", "Microsoft YaHei", sans-serif', serif: 'Georgia, "SimSun", serif' };
interface Persistence { get<T>(key: string): Promise<T | null>; set(key: string, value: unknown): Promise<void> }
export interface SettingsReceipt { saved: boolean; error: string | null }
interface AppearanceState {
  value: MarkdownAppearance; status: 'loading' | 'saved' | 'saving' | 'error'; error: string | null;
  sessionId: string; version: number;
  inputModeError: string | null;
  guardInputMode(guard: InputModeGuard): () => void;
  load(): Promise<void>; change(patch: Partial<MarkdownAppearance>): Promise<SettingsReceipt>; retry(): Promise<SettingsReceipt>;
  flush(): Promise<void>;
}
type InputModeGuard = (next: MarkdownAppearance['inputMode']) => string | null;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export function createMarkdownSettings(open: () => Promise<Persistence>) {
  const inputModeGuards = new Set<InputModeGuard>();
  let persistence: Promise<Persistence> | null = null, loading: Promise<void> | null = null, revision = 0;
  let queue = Promise.resolve();
  const backend = () => persistence ??= open().catch(error => { persistence = null; throw error; });
  return createStore<AppearanceState>((set, get) => {
    const persist = () => {
      const version = revision, value = get().value;
      set({ status: 'saving', error: null });
      const task = queue.then(async () => {
        try { await (await backend()).set(markdownSettingsKey, value); if (revision === version) set({ status: 'saved', error: null }); return { saved: true, error: null }; }
        catch (error) { const text = `外观设置保存失败：${message(error)}。当前显示已应用，重启可能丢失；正文保存不受影响。`; if (revision === version) set({ status: 'error', error: text }); return { saved: false, error: text }; }
      });
      queue = task.then(() => undefined);
      return task;
    };
    return { value: defaultAppearance, status: 'loading', error: null, inputModeError: null, sessionId: crypto.randomUUID(), version: 0, flush: () => queue,
      guardInputMode(guard) { inputModeGuards.add(guard); return () => { inputModeGuards.delete(guard); }; },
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
      change(patch) {
        const previous = get().value;
        if (patch.inputMode && patch.inputMode !== previous.inputMode) {
          for (const guard of inputModeGuards) {
            const error = guard(patch.inputMode);
            if (error) { set({ inputModeError: error }); return Promise.resolve({ saved: false, error }); }
          }
        }
        let enhancement = patch.readingEnhancement ?? previous.readingEnhancement;
        // Legacy tools may explicitly enable/disable their own mode. Scalar edits
        // only retain parameters; they never activate an inactive effect.
        if (!patch.readingEnhancement) {
          for (const [key, mode] of [['readingPlate', 'plate'], ['textHalo', 'halo']] as const) {
            const next = patch[key];
            if (next && next.tone !== previous[key].tone) enhancement = { ...enhancement,
              mode: next.tone !== 'off' ? mode : enhancement.mode === mode ? 'off' : enhancement.mode };
          }
        }
        const value = appearanceSchema.parse({ ...previous, ...patch, readingEnhancement: enhancement });
        revision++; set({ value, version: revision, ...(patch.inputMode && { inputModeError: null }) }); return persist();
      },
      retry() { revision++; set({ version: revision }); return persist(); },
    };
  });
}
export const markdownSettings = createMarkdownSettings(async () => {
  if (!isTauri()) throw new Error('桌面设置存储不可用');
  return new SettingsStore(await Database.load('sqlite:mosaicmind.db'));
});
