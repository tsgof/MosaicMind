import { z } from 'zod';
import type { markdownSettings } from '../editor/markdownSettings';
import { adjustableGrainKernelSchema } from '../editor/markdownReadingEnhancement';
import { appearanceValueHandler } from './appearanceValueHandler';
import { readAdaptiveEnhancement } from './markdownReadingEnhancementV3';
import { changeGrainKernel, changeMaterialEnhancement, markdownReadingEnhancementV4, materialEnhancementPatchSchema } from './markdownReadingEnhancementV4';

const [mode, grain, ...others] = materialEnhancementPatchSchema.options;
export const adjustableEnhancementPatchSchema = z.discriminatedUnion('kind', [mode, grain.extend({ kernel: adjustableGrainKernelSchema }), ...others]);
const [get, change, reset, retry] = markdownReadingEnhancementV4.input.options;
const input = z.discriminatedUnion('action', [get, change.extend({ patch: adjustableEnhancementPatchSchema }), reset, retry]);
const snapshot = markdownReadingEnhancementV4.output.shape.snapshot.unwrap();
const value = snapshot.shape.value.extend({ grainKernel: adjustableGrainKernelSchema });
const output = markdownReadingEnhancementV4.output.extend({ version: z.literal(5), snapshot: snapshot.extend({ value }).nullable() });
export const markdownReadingEnhancementV5 = { name: 'markdown_reading_enhancement_v5' as const, input, output,
  description: '查询和调整本窗口互斥阅读增强；细砂玻璃的采样核接受 3–15 的奇数。使用独立背景授权与设置版本校验；参数调整不切模式，提交前可取消，同 ID 返回原回执，保存失败显式 retry。图片仅本地处理。' };

export function changeAdjustableEnhancement(settings: typeof markdownSettings, patch: z.infer<typeof adjustableEnhancementPatchSchema>) {
  const parsed = adjustableEnhancementPatchSchema.parse(patch);
  return parsed.kind === 'grain' ? changeGrainKernel(settings, parsed.kernel) : changeMaterialEnhancement(settings, parsed);
}
const adapter = appearanceValueHandler<z.infer<typeof value>, z.infer<typeof adjustableEnhancementPatchSchema>>({
  label: '阅读增强', parse: args => input.parse(args), validate: result => result,
  read: settings => ({ ...readAdaptiveEnhancement(settings), grainKernel: settings.getState().value.grainKernel }),
  change: changeAdjustableEnhancement, reset: settings => changeAdjustableEnhancement(settings, { kind: 'mode', mode: 'off' }),
});
export const adjustableEnhancementHandler = (settings?: typeof markdownSettings) => async (...args: Parameters<ReturnType<typeof adapter>>) =>
  output.parse({ ...await adapter(settings)(...args), version: 5 });
export const adjustableEnhancementDescriptor = () => ({ name: markdownReadingEnhancementV5.name, description: markdownReadingEnhancementV5.description,
  inputSchema: { ...z.toJSONSchema(input), type: 'object' }, outputSchema: { ...z.toJSONSchema(output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
