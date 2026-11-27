import { expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { attachMarkdownEditor } from './editorPort';
import { createMcpSession } from './mcp';
import { dispose, setup } from './service.fixtures';
import { listFormulaTemplates, runFormulaTemplateInsert } from './markdownFormulaTemplateTool';

it('discovers both standalone tools and returns a document-independent catalog', async () => {
  const c = await setup();
  const mcp = createMcpSession(c.service, { markdownFormatting: true });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const tools = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  expect(tools).toMatchObject({ result: { tools: expect.arrayContaining([
    expect.objectContaining({ name: 'markdown_formula_templates_v1' }), expect.objectContaining({ name: 'markdown_formula_template_insert_v1' }),
  ]) } });
  const request = (args: object) => mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'markdown_formula_templates_v1', arguments: args } });
  expect(await request({})).toMatchObject({ result: { isError: false, structuredContent: listFormulaTemplates() } });
  expect(await request({ source: 'not accepted' })).toMatchObject({ error: { code: -32602 } });
});

it('checks source, cancellation and grants, then applies only once under the original operation ID', async () => {
  const c = await setup();
  const source = 'Keep me';
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
  dispose.push(attachMarkdownEditor(c.store, { patch(patches) {
    const draft = c.session.draft;
    if (draft.content.format !== 'markdown') return false;
    let next = draft.content.source;
    for (const patch of [...patches].reverse()) next = next.slice(0, patch.from) + patch.insert + next.slice(patch.to);
    c.store.getState().edit({ ...draft, content: markdownContent(next) });
    return true;
  } }));
  const args = { ...c.args(), plan: { source, anchor: 0, head: source.length, templateId: 'times', eol: 'lf' } };
  const run = (request = args, signal?: AbortSignal) => runFormulaTemplateInsert(c.service.run, request, signal);
  await expect(run({ ...args, plan: { ...args.plan, source: 'mismatch' } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
  await expect(run({ ...args, localVersion: args.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
  await expect(run(args, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
  const grant = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
  c.grant({ ...grant, actions: ['read', 'draft_read'] });
  await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({ error: { code: 'permission_denied' } });
  expect(c.session.draft.content).toEqual(markdownContent(source));
  c.grant({ ...grant, actions: ['read', 'draft_read', 'edit'] });
  const receipt = await run();
  expect(receipt).toMatchObject({ state: 'draft_applied', operationId: args.operationId });
  expect(c.session.draft.content).toEqual(markdownContent('Keep me $\\times$'));
  await expect(run()).resolves.toEqual(receipt);
  await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({ state: 'conflict' });
});
