import type { z } from 'zod';
import { commandRegistry, type requests, type ApplicationResult } from './contracts';
import { planMarkdownTableEdits, type TableEdit } from '../editor/markdownTables';
import { canReplayStaleMarkdownPatch, readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';

export type RunTableEditTool = (name: 'notes_state' | 'notes_read' | 'notes_patch', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>;
type Request = Omit<z.infer<typeof requests.notes_patch>, 'patches'>;

export async function runFixedTableEdit(run: RunTableEditTool, request: Request,
  plan: { source: string; tableFrom: number; action: TableEdit; unchanged: string }, signal?: AbortSignal) {
  const { operationId, ...snapshot } = request, output = commandRegistry.notes_patch!.output;
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) {
    const failure = await canReplayStaleMarkdownPatch(run, snapshot, result, signal);
    if (failure) return output.parse({ ...failure, operationId, data: {} });
  }
  const invalid = (message: string) => output.parse({ version: 1, correlationId: crypto.randomUUID(), operationId, noteId: snapshot.noteId,
    sessionId: snapshot.sessionId, localVersion: snapshot.localVersion, revision: snapshot.expectedRevision, state: 'failed', data: {},
    error: { code: 'invalid_arguments', next: 'correct_arguments', retryable: false, message } });
  if (source !== null && source !== plan.source) return invalid('提供的原文与固定活动快照不一致。');
  let patches;
  try { patches = planMarkdownTableEdits({ source: plan.source, tableFrom: plan.tableFrom, actions: [plan.action] }); }
  catch (reason) { return invalid(reason instanceof Error ? reason.message : String(reason)); }
  if (!patches.length) return invalid(plan.unchanged);
  return output.parse(await run('notes_patch', { ...request, patches }, signal));
}
