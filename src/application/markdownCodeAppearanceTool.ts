import { z } from 'zod';
import { changeCodeAppearance, codeAppearancePatch, codeAppearanceSchema, defaultCodeAppearance, type CodeAppearance } from '../editor/markdownCodeAppearance';
import { appearanceValueHandler } from './appearanceValueHandler';
import { markdownReadingEnhancementTool } from './markdownReadingEnhancementTool';

const guard = { operationId: z.uuid(), sessionId: z.uuid(), expectedVersion: z.int().nonnegative() };
const input = z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
  z.strictObject({ action: z.literal('change'), ...guard, patch: codeAppearancePatch }),
  z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]);
const snapshot = markdownReadingEnhancementTool.output.shape.snapshot.unwrap().extend({ value: codeAppearanceSchema });
const output = markdownReadingEnhancementTool.output.extend({ version: z.literal(1), snapshot: snapshot.nullable() });
export const markdownCodeAppearanceTool = { name: 'markdown_code_appearance_v1' as const, input, output,
  description: '读取或修改本机 Markdown 分栏／阅读预览的围栏代码主题和换行偏好。需独立代码外观授权，不读取或编辑正文，不改变导出。get 后带会话、版本和固定 operationId；reset 恢复跟随工作台、不换行；保存失败可 retry。' };
export const codeAppearanceHandler = appearanceValueHandler<CodeAppearance, z.infer<typeof codeAppearancePatch>>({
  label: '代码外观', permission: 'Markdown 代码外观', parse: args => input.parse(args), validate: result => output.parse(result),
  read: settings => settings.getState().value.codeAppearance, change: changeCodeAppearance,
  reset: settings => changeCodeAppearance(settings, defaultCodeAppearance),
});
export const codeAppearanceDescriptor = () => ({ name: markdownCodeAppearanceTool.name, description: markdownCodeAppearanceTool.description,
  inputSchema: { ...z.toJSONSchema(input), type: 'object' }, outputSchema: { ...z.toJSONSchema(output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
