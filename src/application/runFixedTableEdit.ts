import type { SourcePatch } from './markdownPatch';
import type { z } from 'zod';
import { commandRegistry, type requests, type ApplicationResult } from './contracts';
import { planMarkdownTableEdits, planMarkdownTableMove, type TableEdit } from '../editor/markdownTables';
import type { TableMoveAction } from '../editor/markdownTableMove';
import { canReplayStaleMarkdownPatch, readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';

export type RunTableEditTool = (name: 'notes_state' | 'notes_read' | 'notes_patch', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>;
type Request = Omit<z.infer<typeof requests.notes_patch>, 'patches'>;

export async function runFixedTableEdit(run: RunTableEditTool, request: Request,
  plan: { source: string; tableFrom: number; action: TableEdit | TableMoveAction; unchanged: string }, signal?: AbortSignal) {
  const { source, tableFrom, action, unchanged } = plan;
  return runFixedTablePatch(run, request, source, unchanged, () =>
    action.kind === 'move_row' || action.kind === 'move_column' ? planMarkdownTableMove({ source, tableFrom, action }) :
      planMarkdownTableEdits({ source, tableFrom, actions: [action] }), signal);
}

export async function runFixedTablePatch(run: RunTableEditTool, request: Request, expected: string, unchanged: string,
  planner: () => SourcePatch[], signal?: AbortSignal) {
  const { operationId, ...snapshot } = request, output = commandRegistry.notes_patch!.output;
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) {
    const failure = await canReplayStaleMarkdownPatch(run, snapshot, result, signal);
    if (failure) return output.parse({ ...failure, operationId, data: {} });
  }
  const invalid = (message: string) => output.parse({ version: 1, correlationId: crypto.randomUUID(), operationId, noteId: snapshot.noteId,
    sessionId: snapshot.sessionId, localVersion: snapshot.localVersion, revision: snapshot.expectedRevision, state: 'failed', data: {},
    error: { code: 'invalid_arguments', next: 'correct_arguments', retryable: false, message } });
  if (source !== null && source !== expected) return invalid('提供的原文与固定活动快照不一致。');
  let patches;
  try { patches = planner(); }
  catch (reason) { return invalid(reason instanceof Error ? reason.message : String(reason)); }
  if (!patches.length) return invalid(unchanged);
  return output.parse(await run('notes_patch', { ...request, patches }, signal));
}
