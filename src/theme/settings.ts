import { z } from 'zod';

export const imageThemeSchema = z.strictObject({ enabled: z.boolean(), seed: z.string().regex(/^#[\da-f]{6}$/i).nullable() });
export const defaultImageTheme = { enabled: true, seed: null } as const;
