import { describe, expect, it, vi } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { attachMarkdownEditor } from './editorPort';
import {
  markdownLinkQueryTool,
  markdownLinkTool,
  runMarkdownLinkQueryTool,
  runMarkdownLinkTool,
} from './markdownLinkTool';
import { validateSourcePatches, type SourcePatch } from './markdownPatch';
import { createMcpSession } from './mcp';
import { dispose, setup } from './service.fixtures';

const link = '[**标签**](https://example.test/old "title")';
async function fixture(source = `段落🧩\r\n\r\n${link}\r\n`) {
  const c = await setup();
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
  const { operationId, ...snapshot } = c.args();
  const args = {
    ...snapshot,
    operationId,
    plan: { source, linkFrom: source.indexOf(link), action: { kind: 'set', url: 'https://example.test/new' } },
  };
  return { ...c, source, linkArgs: args, snapshot };
}

describe('Markdown links MCP extension', () => {
  it('discovers strict independent descriptors and returns only fixed-snapshot results, 64 at a time', async () => {
    const c = await fixture(
      `${'前言🧩 '.repeat(4000)}\n\n${Array(65).fill(link).join('\n\n')}\n\n<https://example.test/automatic>\n`,
    );
    const mcp = createMcpSession(c.service, { markdownFormatting: true });
    dispose.push(mcp.dispose);
    await mcp.handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'synthetic-links', version: '1' },
      },
    });
    await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    const discovered = (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })) as {
      result: { tools: { name: string }[] };
    };
    for (const [name, readOnlyHint] of [
      [markdownLinkQueryTool.name, true],
      [markdownLinkTool.name, false],
    ] as const) {
      expect(discovered.result.tools.find((tool) => tool.name === name)).toMatchObject({
        inputSchema: { additionalProperties: false },
        annotations: { readOnlyHint },
      });
    }
    const call = (id: number, name: string, args: unknown) =>
      mcp.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
    await expect(call(3, markdownLinkTool.name, { ...c.linkArgs, force: true })).resolves.toMatchObject({
      error: { code: -32602 },
    });
    const response = (await call(4, markdownLinkQueryTool.name, c.snapshot)) as {
      result: { structuredContent: unknown };
    };
    const page = markdownLinkQueryTool.output.parse(response.result.structuredContent);
    expect(page.links).toHaveLength(64);
    expect(page.links[0]).toEqual({
      id: `${c.snapshot.sessionId}:${c.snapshot.localVersion}:${c.linkArgs.plan.linkFrom}`,
      from: c.linkArgs.plan.linkFrom,
      to: c.linkArgs.plan.linkFrom + link.length,
      url: 'https://example.test/old',
    });
    expect(page.result.data).toEqual({ format: 'markdown', total: c.source.length });
    expect(page.nextSourceOffset).toBe(c.source.lastIndexOf(link));
    const last = await runMarkdownLinkQueryTool(c.service.run, { ...c.snapshot, sourceOffset: page.nextSourceOffset });
    expect(last.links).toHaveLength(1);
    expect(last.nextSourceOffset).toBeNull();
    await expect(
      runMarkdownLinkQueryTool(c.service.run, { ...c.snapshot, localVersion: c.snapshot.localVersion + 1 }),
    ).resolves.toMatchObject({ links: [], result: { state: 'conflict' } });
    let pages = 0;
    const revoked = await runMarkdownLinkQueryTool((name, args, signal) => {
      if (++pages === 2) c.grant(null);
      return c.service.run(name, args, signal);
    }, c.snapshot);
    expect(revoked).toMatchObject({ links: [], result: { error: { code: 'permission_denied' } } });
  });

  it('applies a single source patch and preserves the original receipt, rejects conflict, forged source and revoked scope', async () => {
    const c = await fixture();
    const apply = vi.fn((patches: readonly SourcePatch[]) => {
      const draft = c.session.draft;
      if (draft.content.format !== 'markdown') return false;
      validateSourcePatches(draft.content.source, patches);
      const [patch] = patches;
      if (!patch || patches.length !== 1) return false;
      const source = draft.content.source;
      c.store
        .getState()
        .edit({
          ...draft,
          content: { ...draft.content, source: source.slice(0, patch.from) + patch.insert + source.slice(patch.to) },
        });
      return true;
    });
    dispose.push(attachMarkdownEditor(c.store, { patch: apply }));
    await expect(
      runMarkdownLinkTool(c.service.run, {
        ...c.linkArgs,
        plan: { ...c.linkArgs.plan, source: c.source + '\nnot the actual draft' },
      }),
    ).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    const first = await runMarkdownLinkTool(c.service.run, c.linkArgs);
    expect(first).toMatchObject({ state: 'draft_applied', operationId: c.linkArgs.operationId });
    expect(c.session.draft.content).toMatchObject({
      source: c.source.replace('https://example.test/old', '<https://example.test/new>'),
    });
    await expect(runMarkdownLinkTool(c.service.run, c.linkArgs)).resolves.toEqual(first);
    await expect(
      c.service.run('operations_get', { projectId: null, operationId: c.linkArgs.operationId }),
    ).resolves.toEqual(first);
    await expect(
      c.service.run('operations_retry', { projectId: null, operationId: c.linkArgs.operationId }),
    ).resolves.toEqual(first);
    await expect(
      runMarkdownLinkTool(c.service.run, { ...c.linkArgs, operationId: crypto.randomUUID() }),
    ).resolves.toMatchObject({ state: 'conflict' });
    const stop = AbortSignal.abort();
    await expect(runMarkdownLinkTool(c.service.run, { ...c.linkArgs, ...c.args() }, stop)).resolves.toMatchObject({
      state: 'cancelled',
    });
    c.grant({ clientId: 'trusted-pipe-id', projectId: null, objects: 'all', actions: ['read', 'draft_read'] });
    await expect(runMarkdownLinkTool(c.service.run, c.linkArgs)).resolves.toMatchObject({
      error: { code: 'permission_denied' },
    });
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('refuses an unavailable or read-only editor without changing the draft', async () => {
    const c = await fixture(),
      locked = vi.fn(() => false);
    dispose.push(attachMarkdownEditor(c.store, { patch: locked }));
    const result = await runMarkdownLinkTool(c.service.run, c.linkArgs);
    expect(result).not.toMatchObject({ state: 'draft_applied' });
    expect(result.error).toBeTruthy();
    expect(locked).toHaveBeenCalledOnce();
    expect(c.session.draft.content).toMatchObject({ source: c.source });
  });
});
