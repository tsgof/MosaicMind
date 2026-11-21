import { commandRegistry, type ApplicationResult } from './contracts';
import type { SourcePatch } from './markdownPatch';
import {
  canReplayStaleMarkdownPatch,
  readActiveMarkdownSnapshot,
  type ActiveMarkdownSnapshot,
} from './readActiveMarkdownSnapshot';

export type RunFixedMarkdown<N extends 'notes_state' | 'notes_read' | 'notes_patch'> = (
  name: N,
  args: unknown,
  signal?: AbortSignal,
) => Promise<ApplicationResult>;

/** An explicit object replacement in a fixed active Markdown draft. Old requests
 * may reach notes_patch only to get its original receipt (or a conflict). */
export async function runFixedMarkdownReplacement<Plan extends { source: string }>(
  run: RunFixedMarkdown<'notes_state' | 'notes_read' | 'notes_patch'>,
  snapshot: ActiveMarkdownSnapshot,
  operationId: string,
  plan: Plan,
  prepare: (plan: Plan) => readonly SourcePatch[],
  unchanged: string,
  signal?: AbortSignal,
) {
  const { source, result } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  const output = commandRegistry.notes_patch!.output;
  if (source === null) {
    const failure = await canReplayStaleMarkdownPatch(run, snapshot, result, signal);
    if (failure) return output.parse({ ...failure, operationId, data: {} });
  }
  const reject = (message: string) =>
    output.parse({
      version: 1,
      correlationId: crypto.randomUUID(),
      operationId,
      noteId: snapshot.noteId,
      sessionId: snapshot.sessionId,
      localVersion: snapshot.localVersion,
      revision: snapshot.expectedRevision,
      state: 'failed',
      data: {},
      error: { code: 'invalid_arguments', next: 'correct_arguments', retryable: false, message },
    });
  if (source !== null && source !== plan.source) return reject('提供的原文与固定活动快照不一致。');
  let patches;
  try {
    patches = prepare(plan);
  } catch (error) {
    return reject(error instanceof Error ? error.message : String(error));
  }
  if (!patches.length) return reject(unchanged);
  return output.parse(await run('notes_patch', { ...snapshot, operationId, patches }, signal));
}
