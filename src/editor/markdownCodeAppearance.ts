import { z } from 'zod';
import type { markdownSettings } from './markdownSettings';

export const codeThemes = ['workspace', 'default', 'dark', 'one-light', 'one-dark', 'vs-light', 'vs-dark',
  'solarized-light', 'tomorrow-night', 'okaidia', 'twilight', 'coy'] as const;
export const codeAppearanceSchema = z.strictObject({ theme: z.enum(codeThemes), wrap: z.boolean() });
export type CodeAppearance = z.infer<typeof codeAppearanceSchema>;
export const defaultCodeAppearance: CodeAppearance = { theme: 'workspace', wrap: false };
export const codeAppearancePatch = codeAppearanceSchema.partial().refine(patch => patch.theme !== undefined || patch.wrap !== undefined);
export function changeCodeAppearance(settings: typeof markdownSettings, patch: z.infer<typeof codeAppearancePatch>) {
  const { theme, wrap } = codeAppearancePatch.parse(patch);
  const current = settings.getState().value.codeAppearance;
  return settings.getState().change({ codeAppearance: { theme: theme ?? current.theme, wrap: wrap ?? current.wrap } });
}
