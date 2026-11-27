import { z } from 'zod';
import { deriveMatrixChart, matrixChartKinds, matrixChartLanguages, matrixChartSpec } from '../domain/markdownMatrixChart';
import { editableTable, queryMarkdownTables } from '../editor/markdownTables';
import { planTableChartFence } from './markdownTableChart';

export const matrixChartPlanSchema = z.strictObject({ source: z.string().max(262144), tableFrom: z.number().int().nonnegative(),
  kind: z.enum(matrixChartKinds), mapping: matrixChartSpec });
export function planMatrixChart(input: z.input<typeof matrixChartPlanSchema>) {
  const { source, tableFrom, kind, mapping } = matrixChartPlanSchema.parse(input);
  const raw = queryMarkdownTables(source).find(table => table.from === tableFrom);
  if (!raw) throw new Error('找不到该顶层 GFM 表格，请重新选择。');
  const table = editableTable(raw);
  const data = deriveMatrixChart(kind, table.rows, mapping);
  return { data, patch: planTableChartFence(source, table, matrixChartLanguages[kind], JSON.stringify(mapping), true) };
}
