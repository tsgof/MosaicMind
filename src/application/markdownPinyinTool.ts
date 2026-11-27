import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { pinyinPlanSchema, planMarkdownPinyin } from './markdownPinyin';
import { runFixedTablePatch, type RunTableEditTool } from './runFixedTableEdit';

export const markdownPinyinTool = {
  name: 'markdown_pinyin_insert_v1' as const,
  description: '为指定汉字写入显式 :pinyin 注音，不猜读音。须 draft_read + edit；给出完整原文、匹配选区或插入光标、汉字和读音。一次可撤销正文补丁，不保存；任务沿 notes_patch operationId。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: pinyinPlanSchema }),
  output: commandRegistry.notes_patch!.output,
};

export function runMarkdownPinyin(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { plan, ...request } = markdownPinyinTool.input.parse(input);
  return runFixedTablePatch(run, request, plan.source, '没有可应用的拼音修改。', () => [planMarkdownPinyin(plan)], signal);
}

export function markdownPinyinDescriptor() {
  const { name, description, input, output } = markdownPinyinTool;
  return { name, description, inputSchema: z.toJSONSchema(input),
    outputSchema: { ...z.toJSONSchema(output, { reused: 'ref' }), type: 'object' },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } };
}
