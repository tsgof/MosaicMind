import { z } from 'zod';

export const readingModeSchema = z.enum(['off', 'blur', 'plate', 'halo']);
export const localBlurSchema = z.object({
  strength: z.number().int().min(0).max(32).catch(8),
  spread: z.number().int().min(0).max(48).catch(12),
});
export const readingEnhancementSchema = z.object({
  mode: readingModeSchema,
  blur: localBlurSchema.catch(() => localBlurSchema.parse({})),
  migrated: z.boolean().catch(false),
});
// v2 schemas above are frozen. Persistence and v3 deliberately use a separate schema.
export const adaptiveReadingModeSchema = z.enum(['off', 'glass', 'blur', 'plate', 'halo']);
export const adaptiveReadingEnhancementSchema = readingEnhancementSchema.extend({ mode: adaptiveReadingModeSchema });
export type ReadingEnhancement = z.infer<typeof adaptiveReadingEnhancementSchema>;

/** One-time deterministic mapping. Legacy parameters remain in their original fields. */
export function migrateReadingEnhancement(value: {
  readingEnhancement?: ReadingEnhancement | undefined;
  readingPlate: { tone: string }; textHalo: { tone: string };
  backdrop: { kind: string; blur: number };
}): ReadingEnhancement {
  if (value.readingEnhancement) return value.readingEnhancement;
  return { mode: value.readingPlate.tone !== 'off' ? 'plate' : value.textHalo.tone !== 'off' ? 'halo'
    : value.backdrop.kind === 'image' && value.backdrop.blur > 0 ? 'blur' : 'off',
  blur: { strength: Math.min(32, value.backdrop.blur), spread: 12 }, migrated: true };
}
