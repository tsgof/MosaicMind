import { describe, expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import type { TablePasteAction } from '../editor/markdownTablePaste';
import { parseMarkdownTableClipboard } from '../editor/parseMarkdownTableClipboard';
import { planMarkdownTableEdits, tablePlanSchema } from '../editor/markdownTables';
import { markdownTablePasteTool, runMarkdownTablePaste } from './markdownTablePasteTool';
import { setup } from './service.fixtures';

const input = '\uFEFF表格 🧩\r\n\r\n| 产品 | 数量 | 备注 |\r\n| :--- | ---: | :---: |\r\n| A | 4 | 甲 |\r\n| B | 9 | 乙 |\r\n\r\n原文  \r\n';
const tableFrom = input.indexOf('| 产品');
const action: TablePasteAction = { kind: 'paste_cells', row: 1, column: 1, cells: [['12', '**井|然**'], ['3', '']] };
const paste = (overrides: Partial<TablePasteAction> = {}) => ({ ...action, cells: action.cells.map(row => [...row]), ...overrides });
const patch = (actions: Parameters<typeof planMarkdownTableEdits>[0]['actions']) => planMarkdownTableEdits({ source: input, tableFrom, actions });

describe('rectangular table paste', () => {
  it('recognizes spreadsheet TSV but leaves native single-cell input alone', () => {
    expect(parseMarkdownTableClipboard('中文、A,B "text"')).toBeNull();
    expect(parseMarkdownTableClipboard('末尾换行\r\n')).toBeNull();
    expect(parseMarkdownTableClipboard('甲\n乙')).toEqual([['甲'], ['乙']]);
    expect(parseMarkdownTableClipboard('"A\tB"\t"我的""说明"\r\n1\t\r\n')).toEqual([['A\tB', '我的"说明'], ['1', '']]);
    expect(parseMarkdownTableClipboard('\t\n\t')).toEqual([['', ''], ['', '']]);
  });

  it('rejects non-rectangular, multiline/invalid quotes and oversized payloads', () => {
    for (const text of ['甲\t乙\n丙', '"甲\n乙"\t1', '"a"s\t1', '"不闭合\t1', '甲\r乙'])
      expect(() => parseMarkdownTableClipboard(text)).toThrow('粘贴需使用');
    expect(() => parseMarkdownTableClipboard('x'.repeat(8193) + '\tY')).toThrow('总容量');
    expect(() => parseMarkdownTableClipboard('x\t'.repeat(32) + 'x')).toThrow('总容量');
  });

  it('plans one CRLF table patch with exact neighboring source and bounded, escaped cells', () => {
    const [result] = patch([paste()]);
    expect(result?.expected).toBe('| 产品 | 数量 | 备注 |\r\n| :--- | ---: | :---: |\r\n| A | 4 | 甲 |\r\n| B | 9 | 乙 |');
    expect(result?.insert).toBe('| 产品 | 数量 | 备注 |\r\n| :--- | ---: | :---: |\r\n| A | 12 | **井\\|然** |\r\n| B | 3 |  |');
    expect(result?.from).toBe(tableFrom);
    expect(input.slice(result!.to)).toBe('\r\n\r\n原文  \r\n');
    expect(() => patch([paste({ column: 2 })])).toThrow('超出表格');
    expect(() => patch([paste({ row: 2 })])).toThrow('超出表格');
    expect(patch([paste({ cells: [['4', '甲'], ['9', '乙']] })])).toEqual([]);
    expect(patch([paste(), paste({ cells: [['4', '甲'], ['9', '乙']] })])).toEqual([]);
    expect(tablePlanSchema.safeParse({ source: input, tableFrom, actions: [paste()] }).success).toBe(false);
  });

  it('rejects out-of-range MCP source and data without changing the active draft', async () => {
    const c = await setup();
    c.store.getState().edit({ ...c.session.draft, content: markdownContent(input) });
    const { row, column, cells: values } = paste();
    const cells = { row, column, cells: values };
    const args = { ...c.args(), plan: { source: input, tableFrom, paste: cells } };
    const run = (options = args, signal?: AbortSignal) => runMarkdownTablePaste(c.service.run, options, signal);
    expect(markdownTablePasteTool.input.safeParse({ ...args, plan: { ...args.plan, paste: { ...cells, cells: [['x'], ['y', 'z']] } } }).success).toBe(false);
    await expect(run({ ...args, plan: { ...args.plan, source: 'different' } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    await expect(run({ ...args, plan: { ...args.plan, paste: { ...cells, row: 2 } } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    await expect(run({ ...args, localVersion: args.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
    await expect(run(args, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
    const grant = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
    c.grant({ ...grant, actions: ['read', 'draft_read'] });
    await expect(run()).resolves.toMatchObject({ error: { code: 'permission_denied' } });
    c.grant({ ...grant, actions: ['read', 'edit'] });
    await expect(run()).resolves.toMatchObject({ error: { code: 'permission_denied' } });
    expect(c.session.draft.content).toMatchObject({ source: input });
  });
});
