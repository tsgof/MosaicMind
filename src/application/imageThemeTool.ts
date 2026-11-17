import { z } from 'zod';
import { appearanceValueHandler } from './appearanceValueHandler';
import { markdownReadingEnhancementTool } from './markdownReadingEnhancementTool';
import type { markdownSettings } from '../editor/markdownSettings';
import { defaultImageTheme, imageThemeSchema } from '../theme/settings';
import { imageThemeRuntime } from '../theme/runtime';

export const imageThemePatch = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('settings'), value: imageThemeSchema }),
  z.strictObject({ kind: z.literal('cancel') }), z.strictObject({ kind: z.literal('recompute') }),
]);
const guard = { operationId: z.string().uuid(), sessionId: z.string().uuid(), expectedVersion: z.number().int().nonnegative() };
const input = z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
  z.strictObject({ action: z.literal('change'), ...guard, patch: imageThemePatch }),
  z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]);
const diagnostic = z.strictObject({ role: z.string(), material: z.string(), color: z.string(), opacity: z.number(), passed: z.number(), total: z.number(), threshold: z.number(), tone: z.number() });
const report = z.strictObject({ status: z.enum(['idle', 'computing', 'ready', 'error', 'cancelled']), taskId: z.number(), settingsVersion: z.number(),
  error: z.string().nullable(), diagnostics: z.array(diagnostic), limitations: z.array(z.string()),
  result: z.strictObject({ fingerprint: z.string(), mode: z.enum(['light', 'dark']), algorithm: z.literal('image-theme-u4-h4/1'),
    seed: z.strictObject({ seed: z.string(), hue: z.number(), chroma: z.number(), meanC: z.number(), effectiveC: z.number(), source: z.enum(['theme', 'image']) }),
    tokens: z.record(z.string(), z.string()) }).nullable() });
const value = z.strictObject({ settings: imageThemeSchema, computation: report });
const snapshot = markdownReadingEnhancementTool.output.shape.snapshot.unwrap().extend({ value });
const output = markdownReadingEnhancementTool.output.extend({ version: z.literal(1), snapshot: snapshot.nullable() });
export const imageThemeTool = { name: 'image_theme_v1' as const,
  description: '本机全软件图片/指定主题自动配色。独立背景授权；get查询设置、任务代次、像素指纹、U4/H4版本、种子、彩度、token、材质诊断及未覆盖限制。settings设置enabled与可空六位HEX种子；指定种子优先，null沿图片，无图保留现有主题。cancel取消当前计算并保留上次结果；recompute重试当前输入；reset恢复自动；retry重试设置持久化，计算失败用recompute。写操作带get返回的sessionId/expectedVersion/固定operationId；同ID查原回执。无正文/上传/导出修改；系统窗口、数学/Mermaid等限制见查询。', input, output };
export function changeImageTheme(settings: typeof markdownSettings, raw: z.infer<typeof imageThemePatch>) {
  const patch = imageThemePatch.parse(raw), runtime = imageThemeRuntime(settings);
  if (patch.kind === 'settings') return settings.getState().change({ imageTheme: patch.value });
  if (patch.kind === 'cancel') runtime.cancel(); else runtime.retry();
  return Promise.resolve({ saved: true, error: null });
}
export const imageThemeHandler = appearanceValueHandler<z.infer<typeof value>, z.infer<typeof imageThemePatch>>({
  label: '图片主题配色', parse: raw => input.parse(raw), validate: result => output.parse(result),
  read: settings => ({ settings: settings.getState().value.imageTheme, computation: imageThemeRuntime(settings).report.getState() }),
  change: changeImageTheme, reset: settings => changeImageTheme(settings, { kind: 'settings', value: defaultImageTheme }),
});
export const imageThemeDescriptor = () => ({ name: imageThemeTool.name, description: imageThemeTool.description,
  inputSchema: { ...z.toJSONSchema(input), type: 'object' }, outputSchema: { ...z.toJSONSchema(output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
