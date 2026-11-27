import { markdownSettings, type SettingsReceipt } from '../editor/markdownSettings';
import type { BackdropGrant } from './markdownBackdropTool';

type Settings = typeof markdownSettings;
type Guard = { operationId: string; sessionId: string; expectedVersion: number };
type Input<P> = { action: 'get' } | ({ action: 'change'; patch: P } & Guard) | ({ action: 'reset' } & Guard) | ({ action: 'retry' } & Guard);
type Snapshot<T> = { sessionId: string; version: number; value: T; persistence: 'loading' | 'saved' | 'saving' | 'error' };
type Code = 'permission_denied' | 'conflict' | 'cancelled' | 'idempotency_conflict' | 'capacity' | 'storage';
type Result<T> = { version: 1; operationId: string | null; state: 'ok' | 'applied' | 'failed' | 'cancelled'; snapshot: Snapshot<T> | null; error: { code: Code; message: string } | null };

/** Bounded per-window receipts for independent appearance values sharing the settings CAS. */
export function appearanceValueHandler<T, P>(options: {
  label: string; permission?: string; incompatibility?: string; parse(input: unknown): Input<P>; validate(result: Result<T>): Result<T>;
  supports?(settings: Settings): boolean;
  read(settings: Settings): T; change(settings: Settings, patch: P): Promise<SettingsReceipt>; reset(settings: Settings): Promise<SettingsReceipt>;
}) {
  const handlers = new WeakMap<Settings, ReturnType<typeof createHandler>>();
  function createHandler(settings: Settings) {
    const operations = new Map<string, { fingerprint: string; result: Promise<Result<T>> }>();
    const snapshot = (): Snapshot<T> => {
      const state = settings.getState();
      return { sessionId: state.sessionId, version: state.version, value: options.read(settings), persistence: state.status };
    };
    return async (input: unknown, authorize: () => BackdropGrant | null, signal?: AbortSignal): Promise<Result<T>> => {
      const args = options.parse(input), grant = authorize(), operationId = args.action === 'get' ? null : args.operationId;
      const allowed = () => { const current = authorize(); return !!grant && current?.principalId === grant.principalId && current?.generation === grant.generation; };
      const fail = (code: Code, message: string, disclose = false): Result<T> => ({ version: 1, operationId,
        state: code === 'cancelled' ? 'cancelled' : 'failed', snapshot: disclose ? snapshot() : null, error: { code, message } });
      const revoked = options.permission ? `${options.permission}授权已撤销。` : '背景授权已撤销。';
      if (!grant) return fail('permission_denied', `请在连接面板独立授权 ${options.permission ?? 'Markdown 背景与阅读辅助'}。`);
      await settings.getState().load();
      if (!allowed()) return fail('permission_denied', revoked);
      if (signal?.aborted) return fail('cancelled', '提交前已取消。');
      const supported = () => options.supports?.(settings) !== false;
      const incompatible = () => fail('conflict', options.incompatibility ?? (settings.getState().value.readingEnhancement.mode === 'grain'
        ? '当前阅读模式超出此版本的表示范围，请使用 markdown_reading_enhancement_v4 重新查询。'
        : '当前阅读模式超出此版本的表示范围，请使用 markdown_reading_enhancement_v3 重新查询。'));
      if (args.action === 'get') return supported() ? { version: 1, operationId: null, state: 'ok', snapshot: snapshot(), error: null } : incompatible();
      const key = grant.principalId + ':' + args.operationId, fingerprint = JSON.stringify(args), prior = operations.get(key);
      if (prior) {
        if (prior.fingerprint !== fingerprint) return fail('idempotency_conflict', '相同 operationId 的参数不能改变。');
        const result = await prior.result;
        return allowed() ? result : fail('permission_denied', revoked);
      }
      // Original receipts are always available; new legacy operations cannot hide
      // or overwrite a state their frozen output schema cannot represent.
      if (!supported()) return incompatible();
      if (operations.size >= 128) return fail('capacity', `本窗口${options.label}操作额度已满，请重启窗口后重新查询。`);
      const state = settings.getState();
      if (state.sessionId !== args.sessionId || state.version !== args.expectedVersion) return fail('conflict', '外观已变化，请重新查询。', true);
      const task = (async (): Promise<Result<T>> => {
        const pending = args.action === 'retry' ? state.retry() : args.action === 'reset' ? options.reset(settings) : options.change(settings, args.patch);
        const applied = snapshot(), receipt = await pending;
        return { version: 1, operationId, state: 'applied', snapshot: { ...applied, persistence: receipt.saved ? 'saved' : 'error' },
          error: receipt.saved ? null : { code: 'storage', message: `${options.label}已应用，保存失败。请查询后显式 retry；同 ID 返回原回执。` } };
      })();
      operations.set(key, { fingerprint, result: task });
      const result = await task;
      return allowed() ? options.validate(result) : fail('permission_denied', '授权已撤销；已开始的保存仍可能完成，重新授权后可用原 operationId 核实。');
    };
  }
  return (settings = markdownSettings) => {
    let handler = handlers.get(settings);
    if (!handler) { handler = createHandler(settings); handlers.set(settings, handler); }
    return handler;
  };
}
