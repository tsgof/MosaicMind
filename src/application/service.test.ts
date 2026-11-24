import { describe,expect,it,vi } from 'vitest';
import { dispose,setup } from './service.fixtures';




import { markdownContent,richTextContent } from '../domain/noteContent';




import { attachMarkdownEditor } from './editorPort';

import { validateSourcePatches } from './markdownPatch';

import { createMcpSession } from './mcp';


import { runMarkdownFormatTool } from './markdownFormatTool';

import { runMarkdownColorTool } from './markdownColorTool';

import { runMarkdownTableTool } from './markdownTableTool';

import { runMarkdownTableQueryTool } from './markdownTableQueryTool';
describe('typed application / MCP boundaries', () => {


  it('queries tables through fixed paged reads; conflicts, cancellation and missing scope disclose no tables', async () => {
    const c = await setup(), table = '| A | B |\n| --- | ---: |\n| x | y |';
    const source = '前言🧩 '.repeat(4000) + '\n\n' + table;
    c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
    const { operationId: _operationId, ...args } = c.args(); void _operationId;
    const result = await runMarkdownTableQueryTool(c.service.run, args);
    expect(result.result).toMatchObject({ state: 'queried', data: { total: source.length, format: 'markdown' } });
    expect(result.tables).toEqual([{ id: `${args.sessionId}:${args.localVersion}:${source.indexOf('| A')}`, tableFrom: source.indexOf('| A'), tableTo: source.length,
      line: 3, rows: 2, columns: 2, align: ['default', 'right'], editable: true }]);
    expect(JSON.stringify(result)).not.toContain('前言'); expect(JSON.stringify(result)).not.toContain('| x');
    const controller = new AbortController(); controller.abort();
    expect((await runMarkdownTableQueryTool(c.service.run, args, controller.signal)).result.state).toBe('cancelled');
    expect((await runMarkdownTableQueryTool(c.service.run, { ...args, localVersion: args.localVersion + 1 })).result.state).toBe('conflict');
    let pages = 0;
    const revoke = await runMarkdownTableQueryTool(async (name, input, signal) => {
      if (++pages === 2) c.grant(null);
      return c.service.run(name, input, signal);
    }, args);
    expect(revoke.tables).toEqual([]); expect(revoke.result.error?.code).toBe('permission_denied');
  });

  it('routes table edits through original permissions, cancellation, conflicts, receipts and retry', async () => {
    const c = await setup(), source = '| A | B |\r\n| --- | --- |\r\n| x | y |\r\n';
    c.store.getState().edit({ ...c.session.draft, content: { ...markdownContent(source), textFormat: { encoding: 'utf-8', bom: true, eol: 'crlf' } } });
    const apply = vi.fn(patches => {
      const draft = c.session.draft;
      if (draft.content.format !== 'markdown') return false;
      validateSourcePatches(draft.content.source, patches);
      let next = draft.content.source;
      for (const patch of [...patches].reverse()) next = next.slice(0, patch.from) + patch.insert + next.slice(patch.to);
      c.store.getState().edit({ ...draft, content: { ...draft.content, source: next } }); return true;
    });
    dispose.push(attachMarkdownEditor(c.store, { patch: apply }));
    const plan = { source, tableFrom: 0, actions: [{ kind: 'set_cell', row: 1, column: 0, value: '可视 | 编辑' }] };
    const args = { ...c.args(), plan };
    const first = await runMarkdownTableTool(c.service.run, args);
    expect(first.state).toBe('draft_applied');
    expect(c.session.draft.content).toMatchObject({ source: source.replace('| x |', '| 可视 \\| 编辑 |'), textFormat: { bom: true, eol: 'crlf' } });
    expect(await runMarkdownTableTool(c.service.run, args)).toEqual(first);
    expect((await c.service.run('operations_get', { projectId: null, operationId: args.operationId })).state).toBe('draft_applied');
    expect((await c.service.run('operations_retry', { projectId: null, operationId: args.operationId })).state).toBe('draft_applied');
    expect((await runMarkdownTableTool(c.service.run, { ...args, operationId: crypto.randomUUID() })).state).toBe('conflict');
    const controller = new AbortController(); controller.abort();
    expect((await runMarkdownTableTool(c.service.run, { ...c.args(), plan }, controller.signal)).state).toBe('cancelled');
    c.grant(null);
    expect((await runMarkdownTableTool(c.service.run, { ...c.args(), plan })).error?.code).toBe('permission_denied');
    expect(apply).toHaveBeenCalledTimes(1);
    expect((await runMarkdownTableTool(c.service.run, { ...c.args(), plan: { ...plan, tableFrom: 2 } })).error?.code).toBe('invalid_arguments');
  });

  it.each([{ label: 'format', kind: 'color', color: 'blue', run: runMarkdownFormatTool }, { label: 'custom color', kind: 'customColor', color: '#157b66', run: runMarkdownColorTool }])('routes $label through authorization, original tasks, conflict, cancellation and idempotency', async ({ kind, color, run }) => {
    const c = await setup();
    const source = c.session.draft.content.format === 'markdown' ? c.session.draft.content.source : '';
    const apply = vi.fn((patches: Parameters<typeof validateSourcePatches>[1]) => {
      const draft = c.session.draft;
      if (draft.content.format !== 'markdown') return false;
      let next = draft.content.source; validateSourcePatches(next, patches);
      for (const patch of [...patches].reverse()) next = next.slice(0, patch.from) + patch.insert + next.slice(patch.to);
      c.store.getState().edit({ ...draft, content: { ...draft.content, source: next } }); return true;
    });
    dispose.push(attachMarkdownEditor(c.store, { patch: apply }));
    const args = { ...c.args(), plan: { source, selections: [{ anchor: 0, head: 1 }], action: { kind, color }, eol: 'crlf' } };
    const first = await run(c.service.run, args);
    expect(first.state).toBe('draft_applied'); expect(apply).toHaveBeenCalledTimes(1);
    expect(c.session.draft.content).toMatchObject({ source: source.replace('A', `!!${color} A!!`) });
    expect(await run(c.service.run, args)).toEqual(first); expect(apply).toHaveBeenCalledTimes(1);
    expect((await c.service.run('operations_get', { projectId: null, operationId: args.operationId })).state).toBe('draft_applied');
    expect((await run(c.service.run, { ...args, operationId: crypto.randomUUID() })).state).toBe('conflict');
    const controller = new AbortController(); controller.abort();
    expect((await run(c.service.run, { ...args, ...c.args() }, controller.signal)).state).toBe('cancelled');
    c.grant(null);
    expect((await run(c.service.run, { ...args, ...c.args() })).state).toBe('failed');
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('discovers a separate formatting descriptor alongside unchanged legacy commands', async () => {
    const c = await setup(), mcp = createMcpSession(c.service, { markdownFormatting: true }); dispose.push(mcp.dispose);
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'format', version: '1' } } });
    await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    const discovered = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as { result: { tools: { name: string }[] } };
    expect(discovered.result.tools).toHaveLength(50); expect(discovered.result.tools.some(tool => tool.name === 'markdown_format_v1')).toBe(true);
    expect(discovered.result.tools.some(tool => tool.name === 'markdown_table_v1')).toBe(true);
    expect(discovered.result.tools.map(tool => tool.name)).toEqual(expect.arrayContaining(['markdown_inline_color_v1', 'markdown_complex_tables_v1', 'markdown_complex_table_edit_v1', 'markdown_table_chart_preview_v1', 'markdown_table_chart_insert_v1', 'markdown_tasks_v1', 'markdown_task_set_v1', 'markdown_table_sort_v1', 'markdown_table_paste_v1', 'markdown_table_move_v1', 'markdown_search_v1', 'markdown_table_size_insert_v1', 'markdown_list_text_query_v1', 'markdown_list_text_set_v1', 'markdown_code_language_query_v1', 'markdown_code_language_set_v1']));
    expect(discovered.result.tools.some(tool => tool.name === 'markdown_image_v1')).toBe(true);
    expect(discovered.result.tools.some(tool => tool.name === 'markdown_images_v1')).toBe(true);
    const invalid = await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'markdown_format_v1', arguments: { ...c.args(), plan: {} } } }) as { error: { code: number } };
    expect(invalid.error.code).toBe(-32602);
  });

  it('continues the original lossy-copy operation only through trusted UI approval, preserving source session', async () => {
    const c = await setup();
    c.store.getState().edit({ title: '旧文档', content: richTextContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'legacy', marks: [{ type: 'bold' }] }] }] }) });
    const args = c.args(), before = structuredClone(c.session.draft);
    expect((await c.service.run('notes_markdown_copy', { ...args, confirmed: true })).error?.code).toBe('invalid_arguments');
    expect((await c.service.run('notes_markdown_copy', args)).state).toBe('awaiting_user');
    expect((await c.service.run('notes_markdown_copy', args)).state).toBe('awaiting_user');
    expect(c.repository.records.size).toBe(1); expect(c.service.pendingConfirmations()).toHaveLength(1);
    const result = await c.service.confirm(args.operationId, true);
    expect(result?.state).toBe('committed'); expect(result?.noteId).toBe(args.operationId);
    expect(c.store.getState().session).toBe(c.session); expect(c.session.draft).toEqual(before);
    const status = await c.service.run('operations_get', { projectId: null, operationId: args.operationId });
    expect(status).toEqual(result); expect(c.repository.records.size).toBe(2);
    expect(await c.service.confirm(args.operationId, true)).toBeNull();
    c.grant({ clientId: 'same', projectId: null, objects: [c.note.id], actions: ['read'] });
    expect((await c.service.run('operations_get', { projectId: null, operationId: args.operationId })).error?.code).toBe('not_visible');
  });

  it.each(['changed', 'expired', 'revoked', 'rejected'])('invalidates or rejects a pending confirmation when %s', async reason => {
    const c = await setup();
    c.store.getState().edit({ title: '旧文档', content: richTextContent({ type: 'doc', content: [{ type: 'paragraph' }] }) });
    const args = c.args(); await c.service.run('notes_markdown_copy', args);
    if (reason === 'changed') c.store.getState().edit({ ...c.session.draft, title: 'later input' });
    if (reason === 'revoked') c.grant(null);
    const clock = reason === 'expired' ? vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 300001) : null;
    try {
      const result = await c.service.confirm(args.operationId, reason !== 'rejected');
      expect(result?.state).toBe(reason === 'rejected' ? 'cancelled' : 'failed'); expect(c.repository.records.size).toBe(1);
    } finally { clock?.mockRestore(); }
  });

  it('denies malformed unauthorised calls without touching repository or disclosing state', async () => {
    const c = await setup(); c.grant(null);
    const read = vi.spyOn(c.repository, 'find');
    const r = await c.service.run('notes_read', { noteId: c.note.id, confirmed: true });
    expect(r.error?.code).toBe('permission_denied'); expect(r.noteId).toBeNull(); expect(r.data).toEqual({}); expect(read).not.toHaveBeenCalled();
  });

  it('enforces project/object/draft grants and rejects unknown fields', async () => {
    const c = await setup();
    expect((await c.service.run('notes_read', { projectId: null, noteId: c.note.id, source: 'draft', confirmed: true })).error?.code).toBe('invalid_arguments');
    c.grant({ clientId: 'x', projectId: null, objects: [c.note.id], actions: ['read'] });
    expect((await c.service.run('notes_read', { projectId: null, noteId: c.note.id, source: 'draft' })).error?.code).toBe('permission_denied');
    expect((await c.service.run('notes_read', { projectId: crypto.randomUUID(), noteId: c.note.id, source: 'saved' })).error?.code).toBe('permission_denied');
    expect((await c.service.run('notes_read', { projectId: null, noteId: crypto.randomUUID(), source: 'saved' })).error?.code).toBe('permission_denied');
    expect((await c.service.run('notes_list', { projectId: null })).error?.code).toBe('permission_denied');
  });

  it('rechecks list authorization after an asynchronous read narrows to object-only access', async () => {
    const c = await setup(), original = c.repository.listPage.bind(c.repository);
    vi.spyOn(c.repository, 'listPage').mockImplementationOnce(async (...args) => {
      const page = await original(...args);
      c.grant({ clientId: 'same', projectId: null, objects: [c.note.id], actions: ['read'] });
      return page;
    });
    const result = await c.service.run('notes_list', { projectId: null });
    expect(result.error?.code).toBe('permission_denied'); expect(result.data).toEqual({});
  });

  it('bounds raw source reads, distinguishes saved/draft, preserves CRLF Unicode and unknown syntax', async () => {
    const c = await setup(), source = c.note.content.format === 'markdown' ? c.note.content.source : '';
    c.store.getState().edit({ title: 'draft', content: markdownContent(source + 'draft') });
    const saved = await c.service.run('notes_read', { projectId: null, noteId: c.note.id, source: 'saved', limit: 3 });
    const draft = await c.service.run('notes_read', { projectId: null, noteId: c.note.id, source: 'draft', offset: source.length });
    expect(saved.data.source).toBe('A🧩'); expect(saved.data.nextOffset).toBe(3); expect(saved.sessionId).toBeNull();
    expect(draft.data.source).toBe('draft'); expect(draft.localVersion).toBe(1);
  });

  it('applies through registered editor once, binds operation identity, rejects stale edits and revocation replay', async () => {
    const c = await setup();
    const patch = vi.fn(patches => {
      const d = c.session.draft; if (d.content.format !== 'markdown') return false;
      let text = d.content.source;
      for (const p of [...patches].reverse()) text = text.slice(0, p.from) + p.insert + text.slice(p.to);
      c.store.getState().edit({ ...d, content: { ...d.content, source: text } }); return true;
    });
    dispose.push(attachMarkdownEditor(c.store, { patch }));
    const a = { ...c.args(), patches: [{ from: 0, to: 1, expected: 'A', insert: '新' }] };
    expect((await c.service.run('notes_patch', a)).state).toBe('draft_applied');
    expect((await c.service.run('notes_patch', a)).localVersion).toBe(1); expect(patch).toHaveBeenCalledTimes(1);
    expect((await c.service.run('notes_patch', { ...a, patches: [{ ...a.patches[0]!, insert: 'other' }] })).error?.code).toBe('operation_mismatch');
    expect((await c.service.run('notes_patch', { ...a, operationId: crypto.randomUUID() })).error?.code).toBe('version_conflict');
    c.grant(null); expect((await c.service.run('notes_patch', a)).error?.code).toBe('permission_denied');
  });

  it('continues the same operation after IME and awaiting-user states', async () => {
    const c = await setup(); dispose.push(attachMarkdownEditor(c.store, { patch: () => true }));
    const args = { ...c.args(), patches: [{ from: 0, to: 1, expected: 'A', insert: 'B' }] };
    c.store.getState().setComposition(true);
    expect((await c.service.run('notes_patch', args)).error?.code).toBe('ime_busy');
    c.store.getState().setComposition(false);
    expect((await c.service.run('notes_patch', args)).state).toBe('draft_applied');
  });
});
