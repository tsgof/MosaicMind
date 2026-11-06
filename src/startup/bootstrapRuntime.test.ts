import { describe, expect, it, vi } from 'vitest';
import { AttemptOwner, runStartupAttempt, startupFailure } from './bootstrapRuntime';

describe('startup attempt lifecycle', () => {
  it('reports the failed stage and duration', async () => {
    await expect(runStartupAttempt([{ stage: 'database-migration', run: async () => { throw startupFailure('database-migration', 'DB_OPEN_FAILED'); } }], new AbortController().signal)).rejects.toMatchObject({ diagnostic: { stage: 'database-migration', code: 'DB_OPEN_FAILED', retryable: true } });
  });
  it('disposes resources once and releases late ownership', async () => {
    const owner = new AttemptOwner(); const dispose = vi.fn(); owner.own(dispose); await owner.dispose(); await owner.dispose(); expect(dispose).toHaveBeenCalledTimes(1);
    const late = vi.fn(); owner.own(late); await Promise.resolve(); expect(late).toHaveBeenCalledTimes(1);
  });
  it('cancels an attempt before the next phase', async () => {
    const controller = new AbortController(); controller.abort();
    await expect(runStartupAttempt([{ stage: 'native-readiness', run: async () => undefined }], controller.signal)).rejects.toMatchObject({ diagnostic: { code: 'ATTEMPT_CANCELLED' } });
  });
});
