import { z } from 'zod';
import type { markdownSettings } from '../editor/markdownSettings';
import { adaptiveReadingEnhancementSchema, adaptiveReadingModeSchema } from '../editor/markdownReadingEnhancement';
import { enhancementPatchSchema, changeReadingEnhancement, markdownReadingEnhancementTool } from './markdownReadingEnhancementTool';
import { appearanceValueHandler } from './appearanceValueHandler';

export const adaptiveEnhancementPatchSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('mode'), mode: adaptiveReadingModeSchema }),
  ...enhancementPatchSchema.options.slice(1),
]);
const guard = { operationId: z.string().uuid(), sessionId: z.string().uuid(), expectedVersion: z.number().int().nonnegative() };
const input = z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
  z.strictObject({ action: z.literal('change'), ...guard, patch: adaptiveEnhancementPatchSchema }),
  z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]);
const oldSnapshot = markdownReadingEnhancementTool.output.shape.snapshot.unwrap();
const value = oldSnapshot.shape.value.extend({ enhancement: adaptiveReadingEnhancementSchema,
  glass: z.strictObject({ adaptation: z.literal('automatic'), withoutImage: z.literal('readable_plate'), processing: z.literal('local_only') }) });
const output = markdownReadingEnhancementTool.output.extend({ version: z.literal(3), snapshot: oldSnapshot.extend({ value }).nullable() });
export const markdownReadingEnhancementV3 = { name: 'markdown_reading_enhancement_v3' as const,
  description: '本窗口互斥阅读增强 off/glass/blur/plate/halo。glass 是自动局部取色、对比度底板和有限背景模糊，不改前景或正文；无图或采样失败用可读底板。图片只本地处理，不返回图片或路径。独立背景授权；get 后带 sessionId/expectedVersion/稳定 operationId 修改，提交前可取消，同 ID 返回原回执，保存失败用新 retry。参数修改不切模式，reset 仅关闭；派生绘制不持久化。玻璃状态下旧阅读工具返回 conflict，改用 v3。', input, output };

/** Shared trusted UI / internal AI / MCP domain mutation. Old patches retain their handler. */
export function changeAdaptiveEnhancement(settings: typeof markdownSettings, patch: z.infer<typeof adaptiveEnhancementPatchSchema>) {
  const parsed = adaptiveEnhancementPatchSchema.parse(patch);
  if (parsed.kind === 'mode') return settings.getState().change({ readingEnhancement: { ...settings.getState().value.readingEnhancement, mode: parsed.mode } });
  return changeReadingEnhancement(settings, parsed);
}
export function readAdaptiveEnhancement(settings: typeof markdownSettings) {
  const v = settings.getState().value;
  return { enhancement: v.readingEnhancement, plate: v.readingPlate, halo: v.textHalo,
    hasImage: v.backdrop.kind === 'image' && !!v.backdrop.image, legacy: { blur: v.backdrop.blur, tint: v.backdrop.tint, rendered: false as const },
    glass: { adaptation: 'automatic', withoutImage: 'readable_plate', processing: 'local_only' } as const };
}
const adapter = appearanceValueHandler<z.infer<typeof value>, z.infer<typeof adaptiveEnhancementPatchSchema>>({
  label: '阅读增强', parse: args => input.parse(args), validate: result => result,
  supports: settings => settings.getState().value.readingEnhancement.mode !== 'grain',
  read: settings => value.parse(readAdaptiveEnhancement(settings)),
  change: changeAdaptiveEnhancement, reset: settings => changeAdaptiveEnhancement(settings, { kind: 'mode', mode: 'off' }),
});
export const adaptiveEnhancementHandler = (settings?: typeof markdownSettings) => async (...args: Parameters<ReturnType<typeof adapter>>) =>
  output.parse({ ...await adapter(settings)(...args), version: 3 });
export const adaptiveEnhancementDescriptor = () => ({ name: markdownReadingEnhancementV3.name, description: markdownReadingEnhancementV3.description,
  inputSchema: { ...z.toJSONSchema(input), type: 'object' }, outputSchema: { ...z.toJSONSchema(output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
