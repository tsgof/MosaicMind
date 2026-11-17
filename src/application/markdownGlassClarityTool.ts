import { z } from 'zod';
import type { markdownSettings } from '../editor/markdownSettings';
import { automaticGlassClarity, glassClaritySchema } from '../editor/markdownGlassClarity';
import { markdownReadingEnhancementTool } from './markdownReadingEnhancementTool';
import { appearanceValueHandler } from './appearanceValueHandler';

const patch = z.strictObject({ clarity: glassClaritySchema.removeCatch() });
const guard = { operationId: z.string().uuid(), sessionId: z.string().uuid(), expectedVersion: z.number().int().nonnegative() };
const input = z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
  z.strictObject({ action: z.literal('change'), ...guard, patch }),
  z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]);
const value = z.strictObject({ clarity: glassClaritySchema.removeCatch(), enabled: z.boolean(), hasImage: z.boolean() });
const snapshot = markdownReadingEnhancementTool.output.shape.snapshot.unwrap().extend({ value });
const output = markdownReadingEnhancementTool.output.extend({ version: z.literal(1), snapshot: snapshot.nullable() });
export const markdownGlassClarityTool = { name: 'markdown_glass_clarity_v1' as const,
  description: '本窗口柔光玻璃清晰度 0–100 整数：0更柔和，100背景最清晰，默认50沿用自动模糊。仅改变背景细节；保留对比底板，不改正文/插图/模式。无图保留参数但使用实色底板。独立背景授权；get后带sessionId/expectedVersion/稳定operationId，提交前可取消，同ID查原回执；保存失败新retry，reset恢复50。旧阅读增强v1/v2/v3契约不变。', input, output };
export function changeGlassClarity(settings: typeof markdownSettings, clarity: number) {
  return settings.getState().change({ glassClarity: patch.parse({ clarity }).clarity });
}
const adapter = appearanceValueHandler<z.infer<typeof value>, z.infer<typeof patch>>({
  label: '玻璃清晰度', parse: args => input.parse(args), validate: result => output.parse(result),
  read: settings => { const v = settings.getState().value; return { clarity: v.glassClarity,
    enabled: v.readingEnhancement.mode === 'glass', hasImage: v.backdrop.kind === 'image' && !!v.backdrop.image }; },
  change: (settings, p) => changeGlassClarity(settings, p.clarity), reset: settings => changeGlassClarity(settings, automaticGlassClarity),
});
export const glassClarityHandler = adapter;
export const glassClarityDescriptor = () => ({ name: markdownGlassClarityTool.name, description: markdownGlassClarityTool.description,
  inputSchema: { ...z.toJSONSchema(input), type: 'object' }, outputSchema: { ...z.toJSONSchema(output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
