import { z } from 'zod';
import type { markdownSettings } from '../editor/markdownSettings';
import { defaultReadingPlate, readingPlateSchema } from '../editor/markdownReadingPlate';
import { appearanceValueHandler } from './appearanceValueHandler';
import { usesGlassPane } from '../editor/markdownReadingEnhancement';

const editable = z.strictObject({ tone: readingPlateSchema.shape.tone.removeCatch(), opacity: readingPlateSchema.shape.opacity.removeCatch() });
const patchSchema = editable.partial().refine(value => Object.keys(value).length > 0);
const guard = { operationId: z.string().uuid(), sessionId: z.string().uuid(), expectedVersion: z.number().int().nonnegative() };
const snapshotSchema = z.strictObject({ sessionId: z.string().uuid(), version: z.number().int().nonnegative(),
  value: editable, persistence: z.enum(['loading', 'saved', 'saving', 'error']) });
export const markdownReadingPlateTool = {
  name: 'markdown_reading_plate_v1' as const,
  description: '查询、调整、关闭或重试保存本窗口 Markdown 正文阅读底板。支持跟随主题、浅色、深色及 0–100 不透明度；开启时四周图片不使用全局模糊和遮罩，关闭恢复原背景效果。需独立背景权限，笔记权限不包含此能力；不读图片，不改正文。修改使用 get 的 sessionId/version 和稳定 operationId，同 ID 返回原回执。',
  input: z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
    z.strictObject({ action: z.literal('change'), ...guard, patch: patchSchema }),
    z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]),
  output: z.strictObject({ version: z.literal(1), operationId: z.string().uuid().nullable(),
    state: z.enum(['ok', 'applied', 'failed', 'cancelled']), snapshot: snapshotSchema.nullable(),
    error: z.strictObject({ code: z.enum(['permission_denied', 'conflict', 'cancelled', 'idempotency_conflict', 'capacity', 'storage']), message: z.string() }).nullable() }),
};
export const readingPlateHandler = appearanceValueHandler<z.infer<typeof editable>, z.infer<typeof patchSchema>>({
  supports: settings => !usesGlassPane(settings.getState().value.readingEnhancement.mode),
  label: '底板', parse: input => markdownReadingPlateTool.input.parse(input), validate: result => markdownReadingPlateTool.output.parse(result),
  read: settings => { const value = settings.getState().value; return { ...value.readingPlate,
    tone: value.readingEnhancement.mode === 'plate' ? value.readingPlate.tone === 'off' ? 'auto' as const : value.readingPlate.tone : 'off' as const }; },
  change: (settings, patch) => changeReadingPlate(settings, patch), reset: settings => changeReadingPlate(settings, defaultReadingPlate),
});

/** Trusted local UI shares the typed settings mutation with the external handler. */
export function changeReadingPlate(settings: typeof markdownSettings, patch: z.infer<typeof patchSchema>) {
  const value = editable.parse({ ...settings.getState().value.readingPlate, ...patchSchema.parse(patch) });
  const enhancement = settings.getState().value.readingEnhancement;
  return settings.getState().change({ readingPlate: value,
    ...(patch.tone !== undefined ? { readingEnhancement: { ...enhancement,
      mode: patch.tone !== 'off' ? 'plate' : enhancement.mode === 'plate' ? 'off' : enhancement.mode } } : {}) });
}
export const markdownReadingPlateDescriptor = () => ({ name: markdownReadingPlateTool.name, description: markdownReadingPlateTool.description,
  inputSchema: { ...z.toJSONSchema(markdownReadingPlateTool.input), type: 'object' }, outputSchema: { ...z.toJSONSchema(markdownReadingPlateTool.output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
