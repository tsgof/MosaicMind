import type { CSSProperties } from 'react';
import { z } from 'zod';

export const readingPlateSchema = z.object({
  tone: z.enum(['off', 'auto', 'light', 'dark']).catch('off'),
  opacity: z.number().int().min(0).max(100).catch(80),
});
export type MarkdownReadingPlate = z.infer<typeof readingPlateSchema>;
export const defaultReadingPlate = readingPlateSchema.parse({});

/** The body column alone receives paint; no opacity/filter on text or editor DOM. */
export function readingPlateStyle(value: MarkdownReadingPlate): CSSProperties {
  return { '--reading-plate-opacity': `${value.opacity}%` } as CSSProperties;
}
