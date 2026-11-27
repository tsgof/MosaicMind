import { z } from 'zod';
import type { markdownSettings } from '../editor/markdownSettings';
import { readingModeSchema, localBlurSchema, readingEnhancementSchema } from '../editor/markdownReadingEnhancement';
import { readingPlateSchema } from '../editor/markdownReadingPlate';
import { textHaloSchema } from '../editor/markdownTextHalo';
import { appearanceValueHandler } from './appearanceValueHandler';
import { usesGlassPane } from '../editor/markdownReadingEnhancement';

const plate = z.strictObject({ tone: z.enum(['auto', 'light', 'dark']), opacity: readingPlateSchema.shape.opacity.removeCatch() });
const halo = z.strictObject({ tone: z.enum(['auto', 'light', 'dark']), radius: textHaloSchema.shape.radius.removeCatch(), opacity: textHaloSchema.shape.opacity.removeCatch() });
const nonempty = <T extends z.ZodRawShape>(shape: T) => z.strictObject(shape).partial().refine(p => Object.keys(p).length > 0);
export const enhancementPatchSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('mode'), mode: readingModeSchema }),
  z.strictObject({ kind: z.literal('blur'), values: nonempty({ strength: localBlurSchema.shape.strength.removeCatch(), spread: localBlurSchema.shape.spread.removeCatch() }) }),
  z.strictObject({ kind: z.literal('plate'), values: nonempty(plate.shape) }),
  z.strictObject({ kind: z.literal('halo'), values: nonempty(halo.shape) }),
]);
const guard = { operationId: z.string().uuid(), sessionId: z.string().uuid(), expectedVersion: z.number().int().nonnegative() };
const input = z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
  z.strictObject({ action: z.literal('change'), ...guard, patch: enhancementPatchSchema }),
  z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]);
// Snapshot exposes retained parameters, plus the single authoritative mode.
const valueSchema = z.strictObject({ enhancement: readingEnhancementSchema, plate: readingPlateSchema, halo: textHaloSchema,
  hasImage: z.boolean(), legacy: z.strictObject({ blur: z.number(), tint: z.number(), rendered: z.literal(false) }) });
const output = z.strictObject({ version: z.literal(2), operationId: z.string().uuid().nullable(),
  state: z.enum(['ok', 'applied', 'failed', 'cancelled']),
  snapshot: z.strictObject({ sessionId: z.string().uuid(), version: z.number().int().nonnegative(), value: valueSchema,
    persistence: z.enum(['loading', 'saved', 'saving', 'error']) }).nullable(),
  error: z.strictObject({ code: z.enum(['permission_denied', 'conflict', 'cancelled', 'idempotency_conflict', 'capacity', 'storage']), message: z.string() }).nullable() });
export const markdownReadingEnhancementTool = { name: 'markdown_reading_enhancement_v2' as const,
  description: '统一 Markdown 阅读增强：off/blur/plate/halo 严格互斥。change 的 kind=mode 显式切换；kind=blur/plate/halo 只保存该模式参数，不切换。blur 仅模糊可见文字附近的背景图片，没有图片时待选图生效。旧全局模糊与遮罩参数保留但不绘制。独立背景权限；不改正文。get 后使用 sessionId/version 与稳定 operationId；同 ID 返回原回执，保存失败显式 retry。v2 独立契约。', input, output };

export function changeReadingEnhancement(settings: typeof markdownSettings, patch: z.infer<typeof enhancementPatchSchema>) {
  const p = enhancementPatchSchema.parse(patch), value = settings.getState().value;
  const readingEnhancement = { ...value.readingEnhancement };
  if (p.kind === 'mode') readingEnhancement.mode = p.mode;
  if (p.kind === 'blur') readingEnhancement.blur = localBlurSchema.parse({ ...readingEnhancement.blur, ...p.values });
  return settings.getState().change({ readingEnhancement,
    ...(p.kind === 'plate' ? { readingPlate: readingPlateSchema.parse({ ...value.readingPlate, ...p.values }) } : {}),
    ...(p.kind === 'halo' ? { textHalo: textHaloSchema.parse({ ...value.textHalo, ...p.values }) } : {}) });
}
const adapter = appearanceValueHandler<z.infer<typeof valueSchema>, z.infer<typeof enhancementPatchSchema>>({
  label: '阅读增强', parse: args => input.parse(args), validate: result => result,
  supports: settings => !usesGlassPane(settings.getState().value.readingEnhancement.mode),
  read: settings => { const v = settings.getState().value; return { enhancement: readingEnhancementSchema.parse(v.readingEnhancement), plate: v.readingPlate, halo: v.textHalo,
    hasImage: v.backdrop.kind === 'image' && !!v.backdrop.image, legacy: { blur: v.backdrop.blur, tint: v.backdrop.tint, rendered: false } }; },
  change: changeReadingEnhancement, reset: settings => changeReadingEnhancement(settings, { kind: 'mode', mode: 'off' }),
});
export const readingEnhancementHandler = (settings?: typeof markdownSettings) => async (...args: Parameters<ReturnType<typeof adapter>>) =>
  output.parse({ ...await adapter(settings)(...args), version: 2 });
export const markdownReadingEnhancementDescriptor = () => ({ name: markdownReadingEnhancementTool.name, description: markdownReadingEnhancementTool.description,
  inputSchema: { ...z.toJSONSchema(input), type: 'object' }, outputSchema: { ...z.toJSONSchema(output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
