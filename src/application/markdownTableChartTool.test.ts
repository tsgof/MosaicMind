import { describe, expect, it, vi } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { attachMarkdownEditor } from './editorPort';
import { validateSourcePatches } from './markdownPatch';
import { createMcpSession } from './mcp';
import { markdownTableChartInsertTool, markdownTableChartPreviewTool, runMarkdownTableChartInsert, runMarkdownTableChartPreview } from './markdownTableChartTool';
import { dispose, setup } from './service.fixtures';

async function fixture() {
  const c = await setup();
  const source = '| 月 | 数量 |\n| --- | --- |\n| 一月 | 42 |\n';
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
  const { operationId, ...snapshot } = c.args();
  const selection = { tableFrom: 0, options: { kind: 'bar', category: 0, value: 1 } };
  const previewArgs = { ...snapshot, selection };
  const reviewedMermaid = 'xychart\n    x-axis ["一月"]\n    bar [42]';
  const insertArgs = { ...snapshot, operationId, reviewedMermaid, plan: { ...selection, source } };
  return { ...c, source, previewArgs, insertArgs };
}

describe('independent table chart MCP extension', () => {
  it('discovers both typed tools and reads an authorized, non-mutating preview over JSON-RPC', async () => {
    const c = await fixture();
    const mcp = createMcpSession(c.service, { markdownFormatting: true });
    dispose.push(mcp.dispose);
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'chart-test', version: '1' } } });
    await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    const found = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as { result: { tools: { name: string }[] } };
    for (const tool of [markdownTableChartPreviewTool, markdownTableChartInsertTool])
      expect(found.result.tools.find(item => item.name === tool.name)).toMatchObject({
        inputSchema: { additionalProperties: false }, annotations: { readOnlyHint: tool === markdownTableChartPreviewTool },
      });
    const call = (args: unknown) => mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: markdownTableChartPreviewTool.name, arguments: args } });
    await expect(call({ ...c.previewArgs, override: true })).resolves.toMatchObject({ error: { code: -32602 } });
    await expect(call(c.previewArgs)).resolves.toMatchObject({ result: { isError: false, structuredContent: { preview: { mermaid: c.insertArgs.reviewedMermaid, points: [{ label: '一月', value: 42 }] } } } });
    expect(c.session.draft.content).toMatchObject({ source: c.source });
    c.grant({ clientId: 'trusted-pipe-id', projectId: null, objects: 'all', actions: ['read'] });
    await expect(runMarkdownTableChartPreview(c.service.run, c.previewArgs)).resolves.toMatchObject({ preview: null, result: { error: { code: 'permission_denied' } } });
  });

  it('guards the reviewed output, exact draft, edit grant, cancellation and original operation receipt', async () => {
    const c = await fixture();
    const patch = vi.fn<Parameters<typeof attachMarkdownEditor>[1]['patch']>(patches => {
      const draft = c.session.draft;
      if (draft.content.format !== 'markdown' || patches.length !== 1) return false;
      validateSourcePatches(draft.content.source, patches);
      const change = patches[0]!;
      c.store.getState().edit({ ...draft, content: markdownContent(draft.content.source.slice(0, change.from) + change.insert + draft.content.source.slice(change.to)) });
      return true;
    });
    dispose.push(attachMarkdownEditor(c.store, { patch }));
    const insert = (args = c.insertArgs, signal?: AbortSignal) => runMarkdownTableChartInsert(c.service.run, args, signal);
    await expect(insert({ ...c.insertArgs, reviewedMermaid: 'different' })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    await expect(insert({ ...c.insertArgs, plan: { ...c.insertArgs.plan, source: c.source + 'extra' } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    await expect(insert({ ...c.insertArgs, localVersion: c.insertArgs.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
    await expect(insert(c.insertArgs, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
    c.grant({ clientId: 'trusted-pipe-id', projectId: null, objects: 'all', actions: ['read', 'draft_read'] });
    await expect(insert()).resolves.toMatchObject({ error: { code: 'permission_denied' } });
    c.grant({ clientId: 'trusted-pipe-id', projectId: null, objects: 'all', actions: ['read', 'draft_read', 'edit'] });
    expect(patch).not.toHaveBeenCalled();
    const first = await insert();
    expect(first).toMatchObject({ operationId: c.insertArgs.operationId, state: 'draft_applied' });
    expect(c.session.draft.content).toMatchObject({ source: c.source.slice(0, -1) + '\n\n```mermaid\n' + c.insertArgs.reviewedMermaid + '\n```\n\n' });
    await expect(insert()).resolves.toEqual(first);
    await expect(insert({ ...c.insertArgs, operationId: crypto.randomUUID() })).resolves.toMatchObject({ state: 'conflict' });
    await expect(c.service.run('operations_retry', { operationId: c.insertArgs.operationId, projectId: null })).resolves.toEqual(first);
    expect(patch).toHaveBeenCalledOnce();
  });
});
