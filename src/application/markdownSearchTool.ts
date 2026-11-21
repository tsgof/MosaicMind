import { z } from 'zod';
import { EditorState } from '@codemirror/state';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';
import { literalMatches, literalQuery, type SearchRange } from '../editor/markdownSearchQuery';
import { searchRegex } from '../editor/markdownRegexClient';
import { regexSearchLimit } from '../editor/markdownRegex';
import { sourceOffsetMapper } from '../editor/sourceChanges';

const offset = z.number().int().nonnegative();
export const markdownSearchTool = {
  name: 'markdown_search_v1' as const,
  description:
    '按固定活动 Markdown 草稿查询匹配范围，不改变选区或正文。需 draft_read。文字支持多行、大小写与 Unicode 全字；正则在可取消 Worker 内有界执行，禁止零宽。返回原始 UTF-16 坐标及版本绑定 ID，每页最多 64 条。替换可用授权的 notes_patch 和原操作回执。',
  input: requests.notes_patch.omit({ patches: true, operationId: true }).extend({
    query: z.discriminatedUnion('mode', [
      z.strictObject({
        mode: z.literal('literal'),
        text: z.string().min(1).max(4096),
        caseSensitive: z.boolean().default(false),
        wholeWord: z.boolean().default(false),
      }),
      z.strictObject({
        mode: z.literal('regex'),
        text: z.string().min(1).max(regexSearchLimit.pattern),
        caseSensitive: z.boolean().default(false),
      }),
    ]),
    sourceOffset: offset.default(0),
  }),
  output: z.strictObject({
    version: z.literal(1),
    result: commandRegistry.notes_read!.output,
    matches: z.array(z.strictObject({ from: offset, to: offset, id: z.string().max(128) })).max(64),
    nextSourceOffset: offset.nullable(),
  }),
};

export async function runMarkdownSearchTool(
  run: (name: 'notes_read', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>,
  input: unknown,
  signal?: AbortSignal,
) {
  const { query, sourceOffset, ...snapshot } = markdownSearchTool.input.parse(input);
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  const empty = (result: ApplicationResult) =>
    markdownSearchTool.output.parse({ version: 1, result, matches: [], nextSourceOffset: null });
  if (source === null) return empty(result);
  const failure = (code: 'invalid_arguments' | 'budget_exceeded' | 'app_unavailable', message: string) =>
    empty(
      commandRegistry.notes_read!.output.parse({
        ...result,
        data: {},
        state: 'failed',
        error: { code, message, retryable: false, next: 'none' },
      }),
    );
  const state = EditorState.create({ doc: source });
  const originalOffset = sourceOffsetMapper(source, state.doc);
  let found: readonly SearchRange[];
  if (query.mode === 'literal') {
    const search = literalQuery(query.text.replace(/\r\n|\r/g, '\n'), '', query.caseSensitive, query.wholeWord);
    found = literalMatches(state, search);
  } else {
    const result = await searchRegex(
      { text: state.doc.toString(), pattern: query.text, caseSensitive: query.caseSensitive },
      signal ?? new AbortController().signal,
    );
    // The worker can outlive authorization, the active document, or a local edit.
    const checked = await run('notes_read', { ...snapshot, source: 'draft', offset: 0, limit: 2 }, signal);
    if (checked.error || checked.state !== 'queried') return empty(checked);
    if (signal?.aborted || result.kind === 'cancelled')
      return empty(commandRegistry.notes_read!.output.parse({ ...checked, state: 'cancelled', data: {}, error: null }));
    if (result.kind === 'invalid' || result.kind === 'zero_width')
      return failure('invalid_arguments', result.kind === 'invalid' ? '正则表达式无效。' : '不支持零宽匹配。');
    if (result.kind === 'unavailable') return failure('app_unavailable', '此宿主无法运行正则查找 Worker。');
    if (result.kind !== 'matches') return failure('budget_exceeded', '正则查找未在预算内完成。');
    found = result.matches;
  }
  const page = [];
  for (const match of found) {
    const from = originalOffset(match.from);
    if (from < sourceOffset) continue;
    page.push({
      id: `${snapshot.sessionId}:${snapshot.localVersion}:${from}:${originalOffset(match.to)}`,
      from,
      to: originalOffset(match.to),
    });
    if (page.length === 65) break;
  }
  return markdownSearchTool.output.parse({
    version: 1,
    result,
    matches: page.slice(0, 64),
    nextSourceOffset: page[64]?.from ?? null,
  });
}

export const markdownSearchDescriptor = () => ({
  name: markdownSearchTool.name,
  description: markdownSearchTool.description,
  inputSchema: z.toJSONSchema(markdownSearchTool.input),
  outputSchema: { ...z.toJSONSchema(markdownSearchTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
});
