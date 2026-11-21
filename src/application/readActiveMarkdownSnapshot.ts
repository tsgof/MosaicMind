import type { z } from 'zod';
import { commandRegistry, type requests, type ApplicationResult } from './contracts';

export type ActiveMarkdownSnapshot = Omit<z.infer<typeof requests.notes_patch>, 'patches' | 'operationId'>;
/** A bounded read of one authorized, fixed active draft. No partial body leaves
 * this helper after a conflict, cancellation, revocation or inconsistent page. */
export async function readActiveMarkdownSnapshot(run: (name: 'notes_read', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, snapshot: ActiveMarkdownSnapshot, signal?: AbortSignal): Promise<{ result: ApplicationResult; source: string | null }> {
  let source = '', offset = 0;
  for (let page = 0; page < 18; page++) {
    const result = await run('notes_read', { ...snapshot, source: 'draft', offset, limit: 16384 }, signal);
    if (result.state !== 'queried' || result.error) return { result, source: null };
    const fail = (message: string) => ({ source: null, result: commandRegistry.notes_read!.output.parse({ ...result, state: 'failed', data: {},
      error: { code: 'budget_exceeded', next: 'none', retryable: false, message } }) });
    if (result.data.format !== 'markdown' || result.data.total === undefined || result.data.total > 262144) return fail('仅支持不超过262144 UTF-16单元的 Markdown；较大文档请使用 notes_read/notes_patch。');
    if (result.data.source === undefined || result.data.offset !== offset) return fail('读取范围未核实，请重新读取固定会话。');
    source += result.data.source;
    if (source.length > 262144) return fail('原文超出解析预算。');
    if (result.data.nextOffset != null) { offset = result.data.nextOffset; continue; }
    if (source.length !== result.data.total) return fail('原文未完整读取，请重新核对固定会话。');
    return { result: commandRegistry.notes_read!.output.parse({ ...result, data: { format: 'markdown', total: source.length } }), source };
  }
  throw new Error('Bounded fixed-source read did not finish');
}

/** Permit only an original receipt lookup on an irreversibly old snapshot.
 * Do not pass a future version through to the coordinator: it could become
 * current before dispatch and bypass the fixed-source verification. */
export async function canReplayStaleMarkdownPatch(
  run: (name: 'notes_state', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>,
  snapshot: ActiveMarkdownSnapshot, failure: ApplicationResult, signal?: AbortSignal,
): Promise<ApplicationResult | null> {
  if (failure.error?.code !== 'version_conflict') return failure;
  const current = await run('notes_state', { projectId: snapshot.projectId, noteId: snapshot.noteId }, signal);
  if (current.state !== 'queried' || current.error) return current;
  if (current.sessionId === snapshot.sessionId &&
      !((current.localVersion ?? 0) > snapshot.localVersion || (current.revision ?? 0) > snapshot.expectedRevision)) return failure;
  return null;
}
