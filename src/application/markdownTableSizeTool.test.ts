import { expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { queryMarkdownTables } from '../editor/markdownTables';
import { planMarkdownTableSize } from '../editor/markdownTableSize';
import { attachMarkdownEditor } from './editorPort';
import { createMcpSession } from './mcp';
import { markdownTableSizeTool, runMarkdownTableSize } from './markdownTableSizeTool';
import { validateSourcePatches } from './markdownPatch';
import { dispose, setup } from './service.fixtures';

it('creates one header plus the chosen size while preserving selection and CRLF, rejects active block interiors', () => {
  const source = '\ufeff# 标题\r\n\r\n保留 🧩  \r\n\n尾部';
  const from = source.indexOf('保留'),
    to = from + '保留 🧩'.length;
  const input = { source, anchor: to, head: from, columns: 9, dataRows: 9, eol: 'crlf' as const };
  const patch = planMarkdownTableSize(input);
  const inserted = source.slice(0, patch.from) + patch.insert + source.slice(patch.to);
  expect(patch.from).toBe(to);
  expect(patch.to).toBe(to);
  expect(inserted.replace(patch.insert, '')).toBe(source);
  expect(patch.insert.replaceAll('\r\n', '')).not.toContain('\n');
  const [table] = queryMarkdownTables(inserted);
  expect(table?.rows).toHaveLength(10);
  expect(table?.rows.every((row) => row.length === 9)).toBe(true);
  expect(planMarkdownTableSize({ ...input, anchor: 0, head: 0, columns: 1, dataRows: 1 }).from).toBe(1);
  expect(() => planMarkdownTableSize({ ...input, columns: 10 })).toThrow();
  expect(() => planMarkdownTableSize({ ...input, anchor: to - 1 })).toThrow();
  const frontMatter = '\ufeff---\r\ntitle: 原标题\r\n---\r\n正文';
  expect(() => planMarkdownTableSize({ ...input, source: frontMatter, anchor: 1, head: 1 })).toThrow(/文档元数据/);
  for (const block of [
    '```md\ncode\n```',
    '> 引用文字',
    '- 列表文字',
    '文字 [链接](https://example.test)',
    '| A |\n|---|\n| B |',
  ]) {
    const point = block.includes('https') ? block.indexOf('https') : Math.floor(block.length / 2);
    expect(() =>
      planMarkdownTableSize({ source: block, anchor: point, head: point, columns: 1, dataRows: 1, eol: 'lf' }),
    ).toThrow();
  }
});

it('discovers explicit dimensions, preserves receipt on retry, and rejects stale, cancelled or unauthorized inserts', async () => {
  const c = await setup();
  if (c.session.draft.content.format !== 'markdown') throw new Error('fixture');
  const source = c.session.draft.content.source,
    at = source.indexOf('```');
  const args = { ...c.args(), plan: { source, anchor: at, head: at, eol: 'crlf', columns: 2, dataRows: 3 } };
  let applications = 0;
  dispose.push(
    attachMarkdownEditor(c.store, {
      patch(patches) {
        applications++;
        const draft = c.session.draft;
        if (draft.content.format !== 'markdown') return false;
        validateSourcePatches(draft.content.source, patches);
        const [patch] = patches;
        if (!patch) return false;
        c.store.getState().edit({
          ...draft,
          content: markdownContent(
            draft.content.source.slice(0, patch.from) + patch.insert + draft.content.source.slice(patch.to),
          ),
        });
        return true;
      },
    }),
  );
  const mcp = createMcpSession(c.service, { markdownFormatting: true });
  dispose.push(mcp.dispose);
  await mcp.handle({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'size-test', version: '1' } },
  });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const listed = (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })) as {
    result: { tools: { name: string }[] };
  };
  expect(listed.result.tools.find((tool) => tool.name === markdownTableSizeTool.name)).toMatchObject({
    inputSchema: { additionalProperties: false },
  });
  const send = (input: unknown) =>
    mcp.handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: markdownTableSizeTool.name, arguments: input },
    });
  await expect(send({ ...args, plan: { ...args.plan, dataRows: 0 } })).resolves.toMatchObject({
    error: { code: -32602 },
  });
  const stopped = new AbortController();
  stopped.abort();
  await expect(runMarkdownTableSize(c.service.run, args, stopped.signal)).resolves.toMatchObject({
    state: 'cancelled',
  });
  const result = await runMarkdownTableSize(c.service.run, args);
  expect(result.state).toBe('draft_applied');
  await expect(send(args)).resolves.toMatchObject({ result: { structuredContent: result } });
  await expect(c.service.run('operations_retry', { projectId: null, operationId: args.operationId })).resolves.toEqual(
    result,
  );
  await expect(
    runMarkdownTableSize(c.service.run, { ...args, operationId: crypto.randomUUID() }),
  ).resolves.toMatchObject({ state: 'conflict' });
  c.grant(null);
  await expect(runMarkdownTableSize(c.service.run, args)).resolves.toMatchObject({
    error: { code: 'permission_denied' },
  });
  expect(applications).toBe(1);
});
