import { z } from 'zod';
import type { CSSProperties } from 'react';

export const textHaloSchema = z.object({
  tone: z.enum(['off', 'auto', 'light', 'dark']).catch('off'),
  radius: z.number().int().min(1).max(20).catch(6),
  opacity: z.number().int().min(0).max(100).catch(75),
});
export type MarkdownTextHalo = z.infer<typeof textHaloSchema>;
export const defaultTextHalo = textHaloSchema.parse({});
export function textHaloStyle(value: MarkdownTextHalo): CSSProperties {
  return { '--text-halo-radius': `${value.radius}px`, '--text-halo-opacity': `${value.opacity}%` } as CSSProperties;
}
