export type ErrorCode = 'invalid_input' | 'not_found' | 'conflict' | 'storage' | 'unknown';

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public override readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function normalizeError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  return new AppError('unknown', '本地操作失败，请稍后重试。', error);
}
