import { z } from 'zod';
import type { markdownSettings } from '../editor/markdownSettings';
import { grainKernelSchema, materialReadingEnhancementSchema, materialReadingModeSchema, type GrainKernel } from '../editor/markdownReadingEnhancement';
import { adaptiveEnhancementPatchSchema, changeAdaptiveEnhancement, markdownReadingEnhancementV3, readAdaptiveEnhancement } from './markdownReadingEnhancementV3';
import { appearanceValueHandler } from './appearanceValueHandler';

export const materialEnhancementPatchSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('mode'), mode: materialReadingModeSchema }),
  z.strictObject({ kind: z.literal('grain'), kernel: grainKernelSchema }),
  ...adaptiveEnhancementPatchSchema.options.slice(1),
]);
const [get, change, reset, retry] = markdownReadingEnhancementV3.input.options;
const input = z.discriminatedUnion('action', [get, change.extend({ patch: materialEnhancementPatchSchema }), reset, retry]);
const snapshot = markdownReadingEnhancementV3.output.shape.snapshot.unwrap();
const value = snapshot.shape.value.extend({ enhancement: materialReadingEnhancementSchema, grainKernel: grainKernelSchema });
const output = markdownReadingEnhancementV3.output.extend({ version: z.literal(4), snapshot: snapshot.extend({ value }).nullable() });
export const markdownReadingEnhancementV4 = { name: 'markdown_reading_enhancement_v4' as const,
  description: '本窗口互斥阅读增强 off/glass/grain/blur/plate/halo。grain（细砂玻璃）在本地背景上固定随机单点采样，kernel 只接受 3 或 5；无图使用可读底板。参数不切模式，reset 只关闭，派生像素不保存、不外发。需独立背景授权；get 后携带 sessionId/expectedVersion/operationId，提交前可取消，重复同 ID 返回原回执，失败显式 retry。', input, output };

export function changeMaterialEnhancement(settings: typeof markdownSettings, patch: z.infer<typeof materialEnhancementPatchSchema>) {
  const parsed = materialEnhancementPatchSchema.parse(patch);
  if (parsed.kind === 'grain') return changeGrainKernel(settings, parsed.kernel);
  if (parsed.kind === 'mode' && parsed.mode === 'grain') {
    const state = settings.getState();
    return state.change({ readingEnhancement: { ...state.value.readingEnhancement, mode: 'grain' } });
  }
  return changeAdaptiveEnhancement(settings, adaptiveEnhancementPatchSchema.parse(parsed));
}
export function changeGrainKernel(settings: typeof markdownSettings, kernel: GrainKernel) {
  return settings.getState().change({ grainKernel: kernel });
}
const adapter = appearanceValueHandler<z.infer<typeof value>, z.infer<typeof materialEnhancementPatchSchema>>({
  label: '阅读增强', parse: args => input.parse(args), validate: result => result,
  supports: settings => grainKernelSchema.safeParse(settings.getState().value.grainKernel).success,
  incompatibility: '当前采样核超出此版本的表示范围，请使用 markdown_reading_enhancement_v5 重新查询。',
  read: settings => ({ ...readAdaptiveEnhancement(settings), grainKernel: grainKernelSchema.parse(settings.getState().value.grainKernel) }),
  change: changeMaterialEnhancement, reset: settings => changeMaterialEnhancement(settings, { kind: 'mode', mode: 'off' }),
});
export const materialEnhancementHandler = (settings?: typeof markdownSettings) => async (...args: Parameters<ReturnType<typeof adapter>>) =>
  output.parse({ ...await adapter(settings)(...args), version: 4 });
export const materialEnhancementDescriptor = () => ({ name: markdownReadingEnhancementV4.name, description: markdownReadingEnhancementV4.description,
  inputSchema: { ...z.toJSONSchema(input), type: 'object' }, outputSchema: { ...z.toJSONSchema(output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
