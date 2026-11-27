import { z } from 'zod';
import type { markdownSettings } from '../editor/markdownSettings';
import { defaultTextHalo, textHaloSchema } from '../editor/markdownTextHalo';
import { appearanceValueHandler } from './appearanceValueHandler';
import { usesGlassPane } from '../editor/markdownReadingEnhancement';

const editable = z.strictObject({ tone: textHaloSchema.shape.tone.removeCatch(), radius: textHaloSchema.shape.radius.removeCatch(), opacity: textHaloSchema.shape.opacity.removeCatch() });
const patchSchema = editable.partial().refine(value => Object.keys(value).length > 0);
const guard = { operationId: z.string().uuid(), sessionId: z.string().uuid(), expectedVersion: z.number().int().nonnegative() };
const snapshotSchema = z.strictObject({ sessionId: z.string().uuid(), version: z.number().int().nonnegative(),
  value: editable, persistence: z.enum(['loading', 'saved', 'saving', 'error']) });
export const markdownTextHaloTool = {
  name: 'markdown_text_halo_v1' as const,
  description: '查询、调整、关闭或重试保存本机 Markdown 文字外围柔光。色调 off/auto/light/dark、范围1–20px、浓度0–100；auto 跟随底板或正文色调及主题。仅模糊字形外围衬色，不模糊文字或图片，可叠加阅读底板。需独立背景权限；不读图片、不改正文或导出。使用 get 的 sessionId/version 和稳定 operationId；同 ID 返回原回执。',
  input: z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
    z.strictObject({ action: z.literal('change'), ...guard, patch: patchSchema }),
    z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]),
  output: z.strictObject({ version: z.literal(1), operationId: z.string().uuid().nullable(),
    state: z.enum(['ok', 'applied', 'failed', 'cancelled']), snapshot: snapshotSchema.nullable(),
    error: z.strictObject({ code: z.enum(['permission_denied', 'conflict', 'cancelled', 'idempotency_conflict', 'capacity', 'storage']), message: z.string() }).nullable() }),
};
export const textHaloHandler = appearanceValueHandler<z.infer<typeof editable>, z.infer<typeof patchSchema>>({
  supports: settings => !usesGlassPane(settings.getState().value.readingEnhancement.mode),
  label: '文字柔光', parse: input => markdownTextHaloTool.input.parse(input), validate: result => markdownTextHaloTool.output.parse(result),
  read: settings => { const value = settings.getState().value; return { ...value.textHalo,
    tone: value.readingEnhancement.mode === 'halo' ? value.textHalo.tone === 'off' ? 'auto' as const : value.textHalo.tone : 'off' as const }; },
  change: (settings, patch) => changeTextHalo(settings, patch), reset: settings => changeTextHalo(settings, defaultTextHalo),
});

/** Trusted local UI shares the typed settings mutation with the external handler. */
export function changeTextHalo(settings: typeof markdownSettings, patch: z.infer<typeof patchSchema>) {
  const value = editable.parse({ ...settings.getState().value.textHalo, ...patchSchema.parse(patch) });
  const enhancement = settings.getState().value.readingEnhancement;
  return settings.getState().change({ textHalo: value,
    ...(patch.tone !== undefined ? { readingEnhancement: { ...enhancement,
      mode: patch.tone !== 'off' ? 'halo' : enhancement.mode === 'halo' ? 'off' : enhancement.mode } } : {}) });
}
export const markdownTextHaloDescriptor = () => ({ name: markdownTextHaloTool.name, description: markdownTextHaloTool.description,
  inputSchema: { ...z.toJSONSchema(markdownTextHaloTool.input), type: 'object' }, outputSchema: { ...z.toJSONSchema(markdownTextHaloTool.output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
