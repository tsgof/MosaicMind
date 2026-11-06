export const startupStages = [
  'native-readiness', 'database-migration', 'recovery-check', 'close-protection',
  'session-workspace', 'connections', 'renderer-ready',
] as const;

export type StartupStage = typeof startupStages[number];
export interface StartupDiagnostic {
  stage: StartupStage;
  code: string;
  retryable: boolean;
  durationMs: number;
}

export class StartupFailure extends Error {
  constructor(readonly diagnostic: StartupDiagnostic) { super(diagnostic.code); this.name = 'StartupFailure'; }
}

type Disposable = (() => void | Promise<void>) | { dispose(): void | Promise<void> };
export class AttemptOwner {
  private disposers: Array<() => void | Promise<void>> = [];
  private disposed = false;

  own<T extends Disposable>(resource: T): T {
    const dispose: () => void | Promise<void> = typeof resource === 'function' ? resource : () => resource.dispose();
    if (this.disposed) void Promise.resolve().then(dispose).catch(() => undefined);
    else this.disposers.push(dispose);
    return resource;
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    const disposers = this.disposers.splice(0).reverse();
    await Promise.allSettled(disposers.map(dispose => Promise.resolve().then(dispose)));
  }
}

export interface StartupPhaseContext { signal: AbortSignal; owner: AttemptOwner; }
export interface StartupPhase<T> { stage: StartupStage; run(context: StartupPhaseContext): Promise<T>; }

export function startupFailure(stage: StartupStage, code: string, retryable = true): StartupFailure {
  return new StartupFailure({ stage, code, retryable, durationMs: 0 });
}

function safeCode(error: unknown): string {
  if (error instanceof StartupFailure) return error.diagnostic.code;
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') return error.code.slice(0, 80).replace(/[^A-Za-z0-9_.-]/g, '_');
  return 'STARTUP_STAGE_FAILED';
}

export async function runStartupAttempt<T>(phases: readonly StartupPhase<unknown>[], signal: AbortSignal, owner = new AttemptOwner()): Promise<T> {
  for (const phase of phases) {
    if (signal.aborted) throw startupFailure(phase.stage, 'ATTEMPT_CANCELLED');
    const started = performance.now();
    try {
      const value = await phase.run({ signal, owner });
      if (signal.aborted) throw startupFailure(phase.stage, 'ATTEMPT_CANCELLED');
      if (phase.stage === 'renderer-ready') return value as T;
    } catch (error) {
      const diagnostic = error instanceof StartupFailure ? error.diagnostic : { stage: phase.stage, code: safeCode(error), retryable: true, durationMs: 0 };
      throw new StartupFailure({ ...diagnostic, stage: phase.stage, durationMs: Math.max(0, performance.now() - started) });
    }
  }
  throw startupFailure('renderer-ready', 'STARTUP_RUNTIME_MISSING');
}

