import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { planMarkdownHalfWidth } from './markdownHalfWidth';
import { runFixedTablePatch, type RunTableEditTool } from './runFixedTableEdit';

export const markdownHalfWidthTool = {
  name: 'markdown_half_width_v1' as const,
  description: '将固定 UTF-16 区间内的一个 Cherry 全角符号转半角。需要 draft_read 和 edit；不读取本机选区、不保存，一次可撤销，复用 notes_patch 原操作回执。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: z.strictObject({
    source: z.string().max(262144), from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(), expected: z.string().length(1),
  }) }),
  output: commandRegistry.notes_patch!.output,
};

export function runMarkdownHalfWidth(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { plan, ...request } = markdownHalfWidthTool.input.parse(input);
  return runFixedTablePatch(run, request, plan.source, '请提供一个受支持、与原文匹配的全角符号。', () => {
    const patch = planMarkdownHalfWidth(plan.source, plan.from, plan.to, plan.expected);
    return patch ? [patch] : [];
  }, signal);
}

export function markdownHalfWidthDescriptor() {
  const { name, description, input, output } = markdownHalfWidthTool;
  return { name, description, inputSchema: z.toJSONSchema(input),
    outputSchema: { ...z.toJSONSchema(output, { reused: 'ref' }), type: 'object' },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } };
}
