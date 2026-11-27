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
// v2 and v3 describe only the modes those tools can represent.
export const adaptiveReadingModeSchema = z.enum(['off', 'glass', 'blur', 'plate', 'halo']);
export const adaptiveReadingEnhancementSchema = readingEnhancementSchema.extend({ mode: adaptiveReadingModeSchema });
export const materialReadingModeSchema = z.enum([...adaptiveReadingModeSchema.options, 'grain']);
export const materialReadingEnhancementSchema = adaptiveReadingEnhancementSchema.extend({ mode: materialReadingModeSchema });
export const grainKernelSchema = z.union([z.literal(3), z.literal(5)]);
export const grainKernelSizes = [3, 5, 7, 9, 11, 13, 15] as const;
export const adjustableGrainKernelSchema = z.literal(grainKernelSizes);
export type GrainKernel = z.infer<typeof adjustableGrainKernelSchema>;
export type ReadingEnhancement = z.infer<typeof materialReadingEnhancementSchema>;
export const usesGlassPane = (mode: ReadingEnhancement['mode']) => mode === 'glass' || mode === 'grain';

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
