import { z } from 'zod';
import { AppError } from '../../infrastructure/errors';

export const idSchema = z.string().uuid();
export const projectSchema = idSchema.nullable();
export const timestampSchema = z.string().refine(value => Number.isFinite(Date.parse(value)));
export const operationIdSchema = idSchema;

export function pageOffset(cursor: string | null | undefined): number {
  if (!cursor) return 0;
  const offset = Number(cursor);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) throw new AppError('invalid_input', '分页游标无效。');
  return offset;
}
