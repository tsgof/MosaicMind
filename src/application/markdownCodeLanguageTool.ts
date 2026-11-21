import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { codeLanguageSourceLimit, planMarkdownCodeLanguage, queryMarkdownCodeLanguages } from './markdownCodeLanguage';
import { readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';
import { runFixedMarkdownReplacement, type RunFixedMarkdown } from './runFixedMarkdownReplacement';

const offset = z.number().int().nonnegative();
const label = z.string().max(64);
const barePatch = requests.notes_patch.omit({ patches: true });
export const markdownCodeLanguageQuery = {
  name: 'markdown_code_language_query_v1' as const,
  description:
    '查询固定活动草稿中可改标签的闭合顶层普通围栏，按 UTF-16 坐标分页。需 read + draft_read；不返回代码正文。',
  input: barePatch.omit({ operationId: true }).extend({ sourceOffset: offset.default(0) }),
  output: z.strictObject({
    version: z.literal(1),
    result: commandRegistry.notes_read!.output,
    blocks: z
      .array(z.strictObject({ id: z.string(), blockFrom: offset, from: offset, to: offset, expected: label }))
      .max(64),
    nextSourceOffset: offset.nullable(),
  }),
};
export const markdownCodeLanguageSet = {
  name: 'markdown_code_language_set_v1' as const,
  description:
    '提供固定原文、blockFrom、expected 及普通语言标签，仅替换代码围栏语言，不改正文或附加参数；不切换 Mermaid。需 read + draft_read + edit；原 operationId 回执及一次撤销。',
  input: barePatch.extend({
    plan: z.strictObject({
      source: z.string().max(codeLanguageSourceLimit),
      blockFrom: offset,
      expected: label,
      language: label,
    }),
  }),
  output: commandRegistry.notes_patch!.output,
};

export async function runMarkdownCodeLanguageQuery(
  run: RunFixedMarkdown<'notes_read'>,
  input: unknown,
  signal?: AbortSignal,
) {
  const { sourceOffset, ...snapshot } = markdownCodeLanguageQuery.input.parse(input);
  const { source, result } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  const blocks =
    source === null ? [] : queryMarkdownCodeLanguages(source).filter((block) => block.blockFrom >= sourceOffset);
  return markdownCodeLanguageQuery.output.parse({
    version: 1,
    result,
    nextSourceOffset: blocks[64]?.blockFrom ?? null,
    blocks: blocks
      .slice(0, 64)
      .map((block) => ({ ...block, id: `${snapshot.sessionId}:${snapshot.localVersion}:${block.blockFrom}` })),
  });
}
export async function runMarkdownCodeLanguageSet(
  run: RunFixedMarkdown<'notes_state' | 'notes_read' | 'notes_patch'>,
  input: unknown,
  signal?: AbortSignal,
) {
  const { operationId, plan, ...snapshot } = markdownCodeLanguageSet.input.parse(input);
  return runFixedMarkdownReplacement(
    run,
    snapshot,
    operationId,
    plan,
    planMarkdownCodeLanguage,
    '代码语言未改变。',
    signal,
  );
}
export const markdownCodeLanguageDescriptors = () =>
  [markdownCodeLanguageQuery, markdownCodeLanguageSet].map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: z.toJSONSchema(tool.input),
    outputSchema: { ...z.toJSONSchema(tool.output, { reused: 'ref' }), type: 'object' },
    annotations: {
      readOnlyHint: tool === markdownCodeLanguageQuery,
      destructiveHint: tool === markdownCodeLanguageSet,
      idempotentHint: true,
      openWorldHint: false,
    },
  }));
