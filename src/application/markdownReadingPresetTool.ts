import { z } from 'zod';
import { readingPresetSchema, type markdownSettings } from '../editor/markdownSettings';
import { appearanceValueHandler } from './appearanceValueHandler';
import { markdownReadingEnhancementTool } from './markdownReadingEnhancementTool';

type Settings = typeof markdownSettings;
type Preset = z.infer<typeof readingPresetSchema>;

export function applyReadingPreset(settings: Settings, kind: Preset) {
  const state = settings.getState();
  const { backdrop, textColor, fontSize, width, readingEnhancement, readingPreset } = state.value;
  const restore = readingPreset?.restore ?? { backdrop, textColor, fontSize, width, readingEnhancement };
  return state.change({
    backdrop: { ...backdrop, kind: 'color', image: null, name: '', color: kind === 'light' ? '#f6f3ec' : '#202522', tone: kind === 'light' ? 'dark' : 'light' },
    textColor: kind === 'light' ? '#282d29' : '#e6ebe7', fontSize: 18, width: 760,
    readingEnhancement: { ...readingEnhancement, mode: 'off' }, readingPreset: { kind, restore },
  });
}

export function restoreReadingPreset(settings: Settings) {
  const state = settings.getState();
  const preset = state.value.readingPreset;
  return preset ? state.change({ ...preset.restore, readingPreset: null }) : Promise.resolve({ saved: state.status === 'saved', error: state.error });
}

const patch = z.strictObject({ preset: readingPresetSchema });
const guard = { operationId: z.uuid(), sessionId: z.uuid(), expectedVersion: z.int().nonnegative() };
const input = z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
  z.strictObject({ action: z.literal('change'), ...guard, patch }),
  z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]);
const value = z.strictObject({ preset: readingPresetSchema.nullable(), canRestore: z.boolean() });
const snapshot = markdownReadingEnhancementTool.output.shape.snapshot.unwrap().extend({ value });
const output = markdownReadingEnhancementTool.output.extend({ version: z.literal(1), snapshot: snapshot.nullable() });
export const readingPresetTool = { name: 'markdown_reading_preset_v1' as const, input, output,
  description: '查询、应用浅色/深色实色阅读预设，reset 恢复启用前的外观，retry 重试保存。只影响本机 Markdown 外观。独立背景授权，修改绑定 sessionId、expectedVersion 和 operationId。' };
export const readingPresetHandler = appearanceValueHandler<z.infer<typeof value>, z.infer<typeof patch>>({
  label: '实色阅读预设', parse: args => input.parse(args), validate: result => output.parse(result),
  read: settings => { const preset = settings.getState().value.readingPreset; return { preset: preset?.kind ?? null, canRestore: !!preset }; },
  change: (settings, args) => applyReadingPreset(settings, args.preset), reset: restoreReadingPreset,
});
export const readingPresetDescriptor = () => ({ name: readingPresetTool.name, description: readingPresetTool.description,
  inputSchema: { ...z.toJSONSchema(input), type: 'object' }, outputSchema: { ...z.toJSONSchema(output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
