import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { formulaTemplateCategories } from '../domain/markdownFormulaTemplates';
import { formulaTemplatePlanSchema, planMarkdownFormulaTemplate } from './markdownFormulaTemplate';
import { canReplayStaleMarkdownPatch, readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';
import type { RunTableEditTool } from './runFixedTableEdit';

const listOutput = z.strictObject({ version: z.literal(1), categories: z.array(z.strictObject({ label: z.string(), sections: z.array(z.strictObject({
  label: z.string(), groups: z.array(z.strictObject({ label: z.string(), items: z.array(z.strictObject({
    id: z.string(), label: z.string(), latex: z.string(), block: z.boolean(),
  })) })),
})) })) });

export const formulaTemplateListTool = {
  name: 'markdown_formula_templates_v1' as const,
  description: '查询固定离线公式模板目录、分组、稳定 ID 及 LaTeX。不读取任何用户文档或剪贴板。',
  input: z.strictObject({}), output: listOutput,
};
export const formulaTemplateInsertTool = {
  name: 'markdown_formula_template_insert_v1' as const,
  description: '按稳定模板 ID 在已授权的当前活动 Markdown 选区末端插入公式，保留选中文字。需 draft_read 与 edit，原始 UTF-16 坐标与完整固定原文；一次撤销，不保存。状态、取消与重试沿原 notes_patch operationId。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: formulaTemplatePlanSchema }),
  output: commandRegistry.notes_patch!.output,
};

export function listFormulaTemplates() {
  return listOutput.parse({ version: 1, categories: formulaTemplateCategories });
}

export async function runFormulaTemplateInsert(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { operationId, plan, ...snapshot } = formulaTemplateInsertTool.input.parse(input);
  const output = formulaTemplateInsertTool.output;
  const { source, result } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) {
    const failure = await canReplayStaleMarkdownPatch(run, snapshot, result, signal);
    if (failure) return output.parse({ ...failure, operationId, data: {} });
  }
  let patch;
  try {
    if (source !== null && source !== plan.source) throw new Error('原文与固定活动快照不符。');
    patch = planMarkdownFormulaTemplate(plan).patch;
  } catch (error) {
    return output.parse({ ...result, operationId, state: 'failed', data: {}, error: {
      code: 'invalid_arguments', next: 'correct_arguments', retryable: false,
      message: error instanceof Error ? error.message : String(error),
    } });
  }
  return output.parse(await run('notes_patch', { ...snapshot, operationId, patches: [patch] }, signal));
}

export const formulaTemplateDescriptors = () => [formulaTemplateListTool, formulaTemplateInsertTool].map(tool => ({
  name: tool.name, description: tool.description, inputSchema: z.toJSONSchema(tool.input),
  outputSchema: { ...z.toJSONSchema(tool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: tool === formulaTemplateListTool, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}));
