import { z } from 'zod';
import { hexColorSchema } from './markdownBackdrop';
import { contrast, mix, rgb } from './glass/color';
import { solveForeground } from '../theme/palette';

export const editorPlatePresets = {
  default: ['默认', '#ffffff', '#343a40', '#0978d2'], dark: ['暗黑', '#343a40', '#ced4da', '#ffe066'],
  gray: ['沉稳', '#ffffff', '#495057', '#0978d2'], abyss: ['深海', '#1e222a', '#cecfcf', '#4dabf7'],
  green: ['清新', '#ebfbee', '#28803a', '#2b813a'], red: ['热情', '#fff0f6', '#a61e4d', '#da1559'],
  violet: ['淡雅', '#faf6f0', '#3b3330', '#bd4e3e'], blue: ['清幽', '#fbfbfa', '#1a1a1a', '#1a6b8a'],
} as const;
export const editorPlateSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('auto') }),
  z.strictObject({ mode: z.literal('preset'), preset: z.enum(editorPlatePresetsKeys()) }),
  z.strictObject({ mode: z.literal('custom'), color: hexColorSchema }),
]);
function editorPlatePresetsKeys() { return Object.keys(editorPlatePresets) as (keyof typeof editorPlatePresets)[]; }
export type EditorPlate = z.infer<typeof editorPlateSchema>;
export const defaultEditorPlate = { mode: 'auto' } as const;
export const editorPlateRatio = (a: string, b: string) => contrast(rgb(a, [0, 0, 0]), rgb(b, [0, 0, 0]));
export function resolveEditorPlate(plate: EditorPlate) {
  if (plate.mode === 'auto') return null;
  const [, background, text, accent] = plate.mode === 'preset' ? editorPlatePresets[plate.preset] : ['', plate.color, '#263547', '#245e9e'];
  const guard = (color: string, role: 'body' | 'link') => {
    if (editorPlateRatio(color, background) >= 4.5) return color;
    const fixed = solveForeground(color, role, [rgb(background, [0, 0, 0])]);
    return fixed.passed ? fixed.color : editorPlateRatio('#000000', background) >= 4.5 ? '#000000' : '#ffffff';
  };
  const body = guard(text, 'body');
  const muted = '#' + mix(rgb(body, [0, 0, 0]), rgb(background, [0, 0, 0]), .16).map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('');
  return { background, text: body, accent: guard(accent, 'link'), muted: editorPlateRatio(muted, background) >= 4.5 ? muted : body };
}
