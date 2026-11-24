import { expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { attachMarkdownEditor } from './editorPort';
import { validateSourcePatches } from './markdownPatch';
import { markdownComplexTableEdit, runComplexTableEdit, runComplexTableQuery } from './markdownComplexTableTool';
import { setup } from './service.fixtures';

it('enforces fixed draft grants, confirmation boundaries, cancellation and exact receipt replay', async () => {
  const c = await setup();
  const grid = '| A | B | C |\n| --- | --- | --- |\n| a | b | |';
  const source = grid + '\n\n' + grid.split('\n').map(line => '> ' + line).join('\n');
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
  const grant = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
  const target = source.lastIndexOf('| A |');
  const action = { kind: 'set_nested_cell', row: 1, column: 1, value: 'x\nnext' };
  const args = { ...c.args(), source, tableFrom: target, action };
  const run = (request: unknown = args, signal?: AbortSignal) => runComplexTableEdit(c.service.run, request, signal);
  let applied = 0;
  const detach = attachMarkdownEditor(c.store, { patch(patches) {
    const content = c.session.draft.content;
    if (content.format !== 'markdown') return false;
    validateSourcePatches(content.source, patches);
    const text = patches.reduceRight((value, p) => value.slice(0, p.from) + p.insert + value.slice(p.to), content.source);
    applied++;
    c.store.getState().edit({ ...c.session.draft, content: markdownContent(text) });
    return true;
  } });
  try {
    c.grant({ ...grant, actions: ['read', 'draft_read'] });
    const { projectId, noteId, sessionId, expectedRevision, localVersion } = args;
    const snapshot = { projectId, noteId, sessionId, expectedRevision, localVersion };
    const result = await runComplexTableQuery(c.service.run, snapshot);
    expect(result.tables.map(table => table.tableFrom)).toEqual([0, target]);
    expect(JSON.stringify(result)).not.toContain(grid);
    await expect(run()).resolves.toMatchObject({ error: { code: 'permission_denied' } });
    c.grant({ ...grant, actions: ['read', 'draft_read', 'edit'] });
    await expect(run(args, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
    await expect(run({ ...args, localVersion: args.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
    const merge = { kind: 'merge', range: { top: 1, bottom: 1, left: 0, right: 1 } };
    await expect(run({ ...args, tableFrom: 0, action: merge })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    expect(markdownComplexTableEdit.input.safeParse({ ...args, action: { ...merge, confirmed: true } }).success).toBe(false);
    expect(applied).toBe(0);
    const first = await run();
    expect(first.state).toBe('draft_applied');
    expect(c.session.draft.content).toMatchObject({ source: source.replace('> | a | b | |', '> | a | x<br>next | |') });
    expect(await run()).toEqual(first);
    await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({ state: 'conflict' });
    expect(applied).toBe(1);
  } finally { detach(); }
});
