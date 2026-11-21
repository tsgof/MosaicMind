import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { listTextSourceLimit, markdownListTextTargets, planMarkdownListText } from './markdownListText';
import { readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';
import { runFixedMarkdownReplacement, type RunFixedMarkdown } from './runFixedMarkdownReplacement';

const offset = z.number().int().nonnegative();
const sourceText = z.string().max(listTextSourceLimit);
const barePatch = requests.notes_patch.omit({ patches: true });
export const markdownListTextQuery = {
  name: 'markdown_list_text_query_v1' as const,
  description:
    '列出固定活动草稿中可只改文字的顶层单行列表项（含任务及编号）；UTF-16 坐标，64 项一页，需 read + draft_read。不读取未应用的界面输入。',
  input: barePatch.omit({ operationId: true }).extend({ sourceOffset: offset.default(0) }),
  output: z.strictObject({
    version: z.literal(1),
    result: commandRegistry.notes_read!.output,
    items: z
      .array(
        z.strictObject({
          id: z.string(),
          itemFrom: offset,
          from: offset,
          to: offset,
          expected: sourceText,
          checked: z.boolean().nullable(),
        }),
      )
      .max(64),
    nextSourceOffset: offset.nullable(),
  }),
};
export const markdownListTextSet = {
  name: 'markdown_list_text_set_v1' as const,
  description:
    '替换 markdown_list_text_query_v1 返回的一项纯文字；提供与快照一致的原文、itemFrom 和 expected。需 read + draft_read + edit，沿 notes_patch 回执及一次撤销，不自动保存。',
  input: barePatch.extend({
    plan: z.strictObject({ source: sourceText, itemFrom: offset, expected: sourceText, text: sourceText }),
  }),
  output: commandRegistry.notes_patch!.output,
};
export async function runMarkdownListTextQuery(run: RunFixedMarkdown<'notes_read'>, input: unknown, signal?: AbortSignal) {
  const { sourceOffset, ...snapshot } = markdownListTextQuery.input.parse(input);
  const { source, result } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  const items = source === null ? [] : markdownListTextTargets(source).filter((item) => item.itemFrom >= sourceOffset);
  return markdownListTextQuery.output.parse({
    version: 1,
    result,
    nextSourceOffset: items[64]?.itemFrom ?? null,
    items: items.slice(0, 64).map(({ itemFrom, from, to, expected, checked }) => ({
      id: `${snapshot.sessionId}:${snapshot.localVersion}:${itemFrom}`,
      itemFrom,
      from,
      to,
      expected,
      checked,
    })),
  });
}

export async function runMarkdownListTextSet(
  run: RunFixedMarkdown<'notes_state' | 'notes_read' | 'notes_patch'>,
  input: unknown,
  signal?: AbortSignal,
) {
  const { operationId, plan, ...snapshot } = markdownListTextSet.input.parse(input);
  return runFixedMarkdownReplacement(run, snapshot, operationId, plan, planMarkdownListText, '列表项文字未改变。', signal);
}

export const markdownListTextDescriptors = () =>
  [markdownListTextQuery, markdownListTextSet].map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: z.toJSONSchema(tool.input),
    outputSchema: { ...z.toJSONSchema(tool.output, { reused: 'ref' }), type: 'object' },
    annotations: {
      readOnlyHint: tool === markdownListTextQuery,
      destructiveHint: tool === markdownListTextSet,
      idempotentHint: true,
      openWorldHint: false,
    },
  }));
