import { expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { markdownSearchTool, runMarkdownSearchTool } from './markdownSearchTool';
import { createMcpSession } from './mcp';
import { dispose, setup } from './service.fixtures';

it('discovers versioned Markdown search and returns paged source coordinates, not renderer selection', async () => {
  const c = await setup();
  const source = '🧩\r\n' + '中文 中文词\r\n'.repeat(65);
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
  const { operationId: _, ...snapshot } = c.args();
  void _;
  const args = { ...snapshot, query: { mode: 'literal', text: '中文', wholeWord: true } };
  const mcp = createMcpSession(c.service, { markdownFormatting: true });
  dispose.push(mcp.dispose);
  await mcp.handle({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'search-tool-test', version: '1' },
    },
  });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const listed = (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })) as {
    result: { tools: { name: string }[] };
  };
  expect(listed.result.tools.find((tool) => tool.name === markdownSearchTool.name)).toMatchObject({
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { additionalProperties: false },
  });
  const call = (parameters: unknown) =>
    mcp.handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: markdownSearchTool.name, arguments: parameters },
    });
  await expect(call({ ...args, select: true })).resolves.toMatchObject({ error: { code: -32602 } });
  const reply = (await call(args)) as { result: { structuredContent: unknown } };
  const first = markdownSearchTool.output.parse(reply.result.structuredContent);
  expect(first.result.data).toEqual({ format: 'markdown', total: source.length });
  expect(first.matches).toHaveLength(64);
  expect(first.matches.slice(0, 2).map(({ from, to }) => [from, to])).toEqual([
    [4, 6],
    [12, 14],
  ]);
  expect(first.nextSourceOffset).toBe(516);
  await expect(runMarkdownSearchTool(c.service.run, { ...args, sourceOffset: 516 })).resolves.toMatchObject({
    matches: [{ from: 516, to: 518, id: `${snapshot.sessionId}:${snapshot.localVersion}:516:518` }],
    nextSourceOffset: null,
  });
  expect(c.session.localVersion).toBe(snapshot.localVersion);
  expect(c.session.draft.content).toMatchObject({ source });
  const cancelled = new AbortController();
  cancelled.abort();
  await expect(runMarkdownSearchTool(c.service.run, args, cancelled.signal)).resolves.toMatchObject({
    result: { state: 'cancelled' },
    matches: [],
  });
  await expect(
    runMarkdownSearchTool(c.service.run, { ...args, localVersion: snapshot.localVersion + 1 }),
  ).resolves.toMatchObject({ result: { state: 'conflict' }, matches: [] });
  c.grant(null);
  await expect(runMarkdownSearchTool(c.service.run, args)).resolves.toMatchObject({
    result: { error: { code: 'permission_denied' } },
    matches: [],
  });
});
