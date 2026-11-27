import { z } from 'zod';
import { editableTable, queryMarkdownTables } from '../editor/markdownTables';
import { scatterData, scatterLanguage, scatterSpecSchema } from '../domain/markdownTableScatter';
import { planTableChartFence } from './markdownTableChart';

export const tableScatterPlanSchema = z.strictObject({
  source: z.string().max(262144), tableFrom: z.number().int().nonnegative(), mapping: scatterSpecSchema,
});

export function planTableScatter(input: z.input<typeof tableScatterPlanSchema>) {
  const { source, tableFrom, mapping } = tableScatterPlanSchema.parse(input);
  const raw = queryMarkdownTables(source).find(table => table.from === tableFrom);
  if (!raw) throw new Error('找不到该顶层 GFM 表格，请重新选择。');
  const table = editableTable(raw);
  const data = scatterData(table.rows, mapping);
  return { data, patch: planTableChartFence(source, table, scatterLanguage, JSON.stringify(mapping), true) };
}
