import { z } from 'zod';

const schema = z.object({
  MODE: z.enum(['development', 'production']).default('development'),
  DEV: z.boolean().default(false),
  PROD: z.boolean().default(false),
  VITE_APP_ENV: z.enum(['development', 'test', 'production']).optional(),
});

export const env = schema.parse(import.meta.env);
export const appEnvironment = env.VITE_APP_ENV ?? env.MODE;
