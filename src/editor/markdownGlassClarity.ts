import { z } from 'zod';

export const automaticGlassClarity = 50;
/** 50 preserves adaptive blur; higher values reveal background details. */
export const glassClaritySchema = z.number().int().min(0).max(100).catch(automaticGlassClarity);
