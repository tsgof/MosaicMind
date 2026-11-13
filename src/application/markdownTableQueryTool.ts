import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { editableTable, queryMarkdownTables } from '../editor/markdownTables';
import { readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';

export const markdownTableQueryTool = {
  name: 'markdown_tables_v1' as const,
  description: '查询当前活动 Markdown 固定会话中的顶层 GFM 表格，返回绑定 sessionId/localVersion 的稳定 ID、原始 UTF-16 起止、行列数与对齐；不返回单元格正文。需 draft_read；按 notes_read 原授权逐页核对固定 revision/version，冲突或撤权不披露表格。最多262144 UTF-16原文，表格摘要每页最多64项；sourceOffset分页。创建表格使用 markdown_format_v1 的 table，修改/删除使用 markdown_table_v1；任务控制沿 operations_get/cancel/retry。',
  input: requests.notes_patch.omit({ patches: true, operationId: true }).extend({ sourceOffset: z.number().int().nonnegative().default(0) }),
  output: z.strictObject({ version: z.literal(1), result: commandRegistry.notes_read!.output,
    tables: z.array(z.strictObject({ id: z.string().max(128), tableFrom: z.number().int().nonnegative(), tableTo: z.number().int().nonnegative(),
      line: z.number().int().positive(), rows: z.number().int().positive(), columns: z.number().int().positive(),
      align: z.array(z.enum(['default', 'left', 'center', 'right'])).max(32).nullable(), editable: z.boolean() })).max(64), nextSourceOffset: z.number().int().nonnegative().nullable() }),
};

export async function runMarkdownTableQueryTool(run: (name: 'notes_read', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, input: unknown, signal?: AbortSignal) {
  const { sourceOffset, ...snapshot } = markdownTableQueryTool.input.parse(input);
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) return markdownTableQueryTool.output.parse({ version: 1, result, tables: [], nextSourceOffset: null });
    const tables = queryMarkdownTables(source).filter(table => table.from >= sourceOffset), visible = tables.slice(0, 64);
    return markdownTableQueryTool.output.parse({ version: 1, result: { ...result, data: { format: 'markdown', total: source.length } },
      tables: visible.map(table => {
        let editable = true; try { editableTable(table); } catch { editable = false; }
        return { id: `${snapshot.sessionId}:${snapshot.localVersion}:${table.from}`, tableFrom: table.from, tableTo: table.to, line: table.line,
          rows: table.rows.length, columns: table.align.length, align: table.align.length > 32 ? null : table.align, editable };
      }), nextSourceOffset: tables[64]?.from ?? null });
}

export const markdownTableQueryDescriptor = () => ({ name: markdownTableQueryTool.name, description: markdownTableQueryTool.description,
  inputSchema: z.toJSONSchema(markdownTableQueryTool.input), outputSchema: { ...z.toJSONSchema(markdownTableQueryTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
