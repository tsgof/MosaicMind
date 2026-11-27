import { expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { attachMarkdownEditor } from './editorPort';
import { createMcpSession } from './mcp';
import { dispose, setup } from './service.fixtures';
import { runMarkdownPinyin } from './markdownPinyinTool';

it('discovers the standalone tool and applies the authorized fixed patch at most once', async () => {
  const c = await setup(), source = '重阳节';
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
  dispose.push(attachMarkdownEditor(c.store, { patch(patches) {
    const draft = c.session.draft;
    if (draft.content.format !== 'markdown') return false;
    const next = patches.reduceRight((text, p) => text.slice(0, p.from) + p.insert + text.slice(p.to), draft.content.source);
    c.store.getState().edit({ ...draft, content: markdownContent(next) });
    return true;
  } }));
  const mcp = createMcpSession(c.service, { markdownFormatting: true });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const name = 'markdown_pinyin_insert_v1';
  expect(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name })]) } });
  const args = { ...c.args(), plan: { source, from: 0, to: 2, base: '重阳', reading: 'chóng yáng' } };
  const run = (request = args, signal?: AbortSignal) => runMarkdownPinyin(c.service.run, request, signal);
  await expect(run({ ...args, plan: { ...args.plan, source: '重量' } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
  await expect(run({ ...args, localVersion: args.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
  await expect(run(args, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
  const grant = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
  c.grant({ ...grant, actions: ['read', 'draft_read'] });
  await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({ error: { code: 'permission_denied' } });
  expect(c.session.draft.content).toEqual(markdownContent(source));
  c.grant({ ...grant, actions: ['read', 'draft_read', 'edit'] });
  const call = (id: number) => mcp.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
  const receipt = await call(3);
  expect(receipt).toMatchObject({ result: { structuredContent: { state: 'draft_applied', operationId: args.operationId } } });
  expect(c.session.draft.content).toEqual(markdownContent(':pinyin[重阳]{reading="chóng yáng"}节'));
  expect(await call(4)).toEqual(Object.assign({}, receipt, { id: 4 }));
  await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({ state: 'conflict' });
});
