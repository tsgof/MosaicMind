import { z } from 'zod';
import { defaultEditorPlate, editorPlateSchema, type EditorPlate } from '../editor/markdownEditorPlate';
import type { markdownSettings } from '../editor/markdownSettings';
import { appearanceValueHandler } from './appearanceValueHandler';
import { markdownReadingEnhancementTool } from './markdownReadingEnhancementTool';

type Settings = typeof markdownSettings;
export function readEditorPlate(settings: Settings): EditorPlate {
  const { editorPlate, backdrop, readingPreset } = settings.getState().value;
  return backdrop.kind === 'color' && !readingPreset ? { mode: 'custom', color: backdrop.color } : editorPlate;
}
export function changeEditorPlate(settings: Settings, editorPlate: EditorPlate) {
  const state = settings.getState(), { backdrop, readingPreset } = state.value;
  const base = readingPreset?.restore.backdrop ?? backdrop;
  return state.change({ ...readingPreset?.restore, editorPlate: editorPlateSchema.parse(editorPlate), readingPreset: null,
    ...(base.kind === 'color' ? { backdrop: { ...base, kind: 'none' } } : {}),
  });
}
const guard = { operationId: z.uuid(), sessionId: z.uuid(), expectedVersion: z.int().nonnegative() };
const input = z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
  z.strictObject({ action: z.literal('change'), ...guard, patch: editorPlateSchema }),
  z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]);
const snapshot = markdownReadingEnhancementTool.output.shape.snapshot.unwrap().extend({ value: editorPlateSchema });
const output = markdownReadingEnhancementTool.output.extend({ version: z.literal(1), snapshot: snapshot.nullable() });
export const markdownEditorPlateTool = { name: 'markdown_editor_plate_v1' as const, input, output,
  description: '查询、更改或重置本机 Markdown 整页底板。不编辑文档、不改变应用主题。更改或重置会退出当前实色阅读预设（如有），恢复快照中的背景（含图片）、正文颜色、字号、宽度和阅读增强；旧纯色背景由新底板取代。须外观授权。' };
export const editorPlateHandler = appearanceValueHandler<EditorPlate, EditorPlate>({
  label: '整页底板', parse: args => input.parse(args), validate: result => output.parse(result),
  read: readEditorPlate, change: changeEditorPlate, reset: settings => changeEditorPlate(settings, defaultEditorPlate),
});
export const editorPlateDescriptor = () => ({ name: markdownEditorPlateTool.name, description: markdownEditorPlateTool.description,
  inputSchema: { ...z.toJSONSchema(input), type: 'object' }, outputSchema: { ...z.toJSONSchema(output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
