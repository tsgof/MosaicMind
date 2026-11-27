import { expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { attachMarkdownEditor } from './editorPort';
import { createMcpSession } from './mcp';
import { dispose, setup } from './service.fixtures';
import { runMarkdownHalfWidth } from './markdownHalfWidthTool';

it('discovers the standalone tool and applies only one authorized, current UTF-16 patch', async () => {
  const c = await setup(), source = '😀：\r\n`：：` "';
  const from = source.lastIndexOf('：');
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
  dispose.push(attachMarkdownEditor(c.store, { patch(patches) {
    const draft = c.session.draft;
    if (draft.content.format !== 'markdown') return false;
    expect(patches).toEqual([{ from, to: from + 1, expected: '：', insert: ':' }]);
    const [patch] = patches;
    if (!patch) return false;
    const next = draft.content.source.slice(0, patch.from) + patch.insert + draft.content.source.slice(patch.to);
    c.store.getState().edit({ ...draft, content: markdownContent(next) });
    return true;
  } }));
  const mcp = createMcpSession(c.service, { markdownFormatting: true });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const name = 'markdown_half_width_v1';
  expect(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name })]) } });
  const args = { ...c.args(), plan: { source, from, to: from + 1, expected: '：' } };
  const run = (request = args, signal?: AbortSignal) => runMarkdownHalfWidth(c.service.run, request, signal);
  for (const invalid of [{ source: source + 'x' }, { expected: '、' }, { from: from - 1 },
    { from: source.length - 1, to: source.length, expected: '"' }]) {
    await expect(run({ ...args, plan: { ...args.plan, ...invalid } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
  }
  await expect(run({ ...args, localVersion: args.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
  await expect(run(args, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
  const grant = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
  for (const actions of [['read', 'draft_read'], ['read', 'edit']] as const) {
    c.grant({ ...grant, actions: [...actions] });
    await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({ error: { code: 'permission_denied' } });
  }
  expect(c.session.draft.content).toEqual(markdownContent(source));
  c.grant({ ...grant, actions: ['read', 'draft_read', 'edit'] });
  const call = (id: number) => mcp.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
  const receipt = await call(3);
  expect(receipt).toMatchObject({ result: { structuredContent: { state: 'draft_applied', operationId: args.operationId } } });
  expect(c.session.draft.content).toEqual(markdownContent('😀：\r\n`：:` "'));
  expect(await call(4)).toEqual(Object.assign({}, receipt, { id: 4 }));
  await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({ state: 'conflict' });
});
