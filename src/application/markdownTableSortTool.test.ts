import { describe, expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { planMarkdownTableEdits, tablePlanSchema } from '../editor/markdownTables';
import { runMarkdownTableSort } from './markdownTableSortTool';
import { setup } from './service.fixtures';

const parts = {
  before: '\uFEFF标题 🧩\r\n\r\n  ',
  header: '| 项目 | 数值 |  \r\n| :---  | ---: |\t',
  ten: '  | 项目10 | 10 |\t', two: '| 项目2 | 2 |', tie: '  项目2 | 2 ', empty: '| 空白 | |    ',
  after: '\r\n\r\n保留原文  \r\n',
};
const raw = (lines: string[]) => parts.before + [parts.header, ...lines].join('\r\n') + parts.after;
const source = raw([parts.empty, parts.ten, parts.two, parts.tie]);
const tableFrom = source.indexOf(parts.header);
const asc = { kind: 'sort_rows', by: 'text', direction: 'asc', column: 0 } as const;
function result(source: string, tableFrom: number, actions: Parameters<typeof planMarkdownTableEdits>[0]['actions']) {
  const [patch] = planMarkdownTableEdits({ source, tableFrom, actions });
  return patch ? source.slice(0, patch.from) + patch.insert + source.slice(patch.to) : source;
}

describe('staged GFM table sorting', () => {
  it('moves raw physical lines with natural numbers, stable ties, unchanged header/alignment, and CRLF', () => {
    expect(result(source, tableFrom, [{ ...asc, by: 'number', column: 1 }])).toBe(raw([parts.two, parts.tie, parts.ten, parts.empty]));
    expect(result(source, tableFrom, [{ ...asc, by: 'number', column: 1, direction: 'desc' }])).toBe(raw([parts.ten, parts.two, parts.tie, parts.empty]));
    const text = '| 项目 | 说明 |\n| --- | --- |\n| 项目10 | **保留** |\n| 项目2 | \\| |\n| 项目2 | `同值` |';
    expect(result(text, 0, [asc])).toBe('| 项目 | 说明 |\n| --- | --- |\n| 项目2 | \\| |\n| 项目2 | `同值` |\n| 项目10 | **保留** |');
  });

  it('compares exact signed decimals without rounding, keeps blanks last and preserves a net no-op', () => {
    const input = '| 数字 |\n| --- |\n| |\n| 9007199254740993 |\n| -0.20 |\n| 9007199254740992 |\n| -.21 |\n| 0.000 |';
    const numeric = { ...asc, by: 'number' } as const;
    expect(result(input, 0, [numeric])).toBe('| 数字 |\n| --- |\n| -.21 |\n| -0.20 |\n| 0.000 |\n| 9007199254740992 |\n| 9007199254740993 |\n| |');
    const sorted = '| 数字 |\n| --- |\n| 1 |\n| 2 |';
    expect(planMarkdownTableEdits({ source: sorted, tableFrom: 0, actions: [{ ...numeric, direction: 'desc' }, numeric] })).toEqual([]);
    expect(() => result(input.replace('-.21', '2 kg'), 0, [numeric])).toThrow('数字排序只接受');
    expect(() => result(input, 0, [{ ...numeric, column: 1 }])).toThrow('有效列');
    expect(() => result('> ' + input.replaceAll('\n','\n> '), 2, [numeric])).toThrow('顶层 GFM');
  });

  it('applies sort after staged cell changes without broadening the legacy schema', () => {
    const input = '| 名称 | 数值 |\n| --- | ---: |\n| 甲 | 1 |\n| 乙 | 2 |';
    const sort = { ...asc, column: 1, by: 'number' } as const;
    expect(result(input, 0, [{ kind: 'set_cell', row: 1, column: 1, value: '3' }, sort]))
      .toBe('| 名称 | 数值 |\n| --- | ---: |\n| 乙 | 2 |\n| 甲 | 3 |');
    expect(tablePlanSchema.safeParse({ source: input, tableFrom: 0, actions: [sort] }).success).toBe(false);
  });

  it('rejects mismatched original source, future version, missing grants and cancellation', async () => {
    const c = await setup();
    c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
    const args = { ...c.args(), plan: { source, tableFrom, sort: { by: 'number', column: 1, direction: 'asc' } } };
    const run = (options = args, signal?: AbortSignal) => runMarkdownTableSort(c.service.run, options, signal);
    await expect(run({ ...args, plan: { ...args.plan, source: source + '多余' } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    await expect(run({ ...args, localVersion: args.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
    await expect(run(args, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
    const grant = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
    c.grant({ ...grant, actions: ['read', 'draft_read'] });
    await expect(run()).resolves.toMatchObject({ error: { code: 'permission_denied' } });
    c.grant({ ...grant, actions: ['read', 'edit'] });
    await expect(run()).resolves.toMatchObject({ error: { code: 'permission_denied' } });
    expect(c.session.draft.content).toMatchObject({ source });
  });
});
