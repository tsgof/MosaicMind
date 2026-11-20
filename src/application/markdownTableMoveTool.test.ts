import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { attachMarkdownEditor } from './editorPort';
import type { SourcePatch } from './markdownPatch';
import { markdownTableMoveDescriptor, markdownTableMoveTool, runMarkdownTableMove } from './markdownTableMoveTool';
import { setup } from './service.fixtures';

const source = '前文\n\n| A | B |\n| :--- | ---: |\n| a | 1 |\n| b | 2 |\n\n保留  ';
const tableFrom = source.indexOf('| A');
const move = { kind: 'move_column', from: 0, to: 1 } as const;

it('freezes the new move descriptor independently and rejects authority injection and header movement', () => {
  const d = markdownTableMoveDescriptor(), hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  expect({ name: d.name, input: hash(d.inputSchema), output: hash(d.outputSchema), annotations: d.annotations }).toMatchSnapshot();
  const args = { projectId: null, noteId: crypto.randomUUID(), sessionId: crypto.randomUUID(), operationId: crypto.randomUUID(), localVersion: 0, expectedRevision: 1, plan: { source, tableFrom, move } };
  expect(markdownTableMoveTool.input.safeParse(args).success).toBe(true);
  expect(markdownTableMoveTool.input.safeParse({ ...args, grant: 'all' }).success).toBe(false);
  expect(markdownTableMoveTool.input.safeParse({ ...args, plan: { ...args.plan, move: { kind: 'move_row', from: 0, to: 1 } } }).success).toBe(false);
});

it('checks grants, cancellation and source, applies one fixed patch, then returns the original receipt', async () => {
  const c = await setup();
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
  const args = { ...c.args(), plan: { source, tableFrom, move } };
  const run = (request: unknown = args, signal?: AbortSignal) => runMarkdownTableMove(c.service.run, request, signal);
  const apply = vi.fn((patches: readonly SourcePatch[]) => {
    const [p] = patches;
    if (patches.length !== 1 || !p || source.slice(p.from, p.to) !== p.expected) return false;
    c.store.getState().edit({ ...c.session.draft, content: markdownContent(source.slice(0, p.from) + p.insert + source.slice(p.to)) });
    return true;
  });
  const detach = attachMarkdownEditor(c.store, { patch: apply });
  const grant = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
  try {
    c.grant({ ...grant, actions: ['read', 'draft_read'] });
    await expect(run()).resolves.toMatchObject({ error: { code: 'permission_denied' } });
    c.grant({ ...grant, actions: ['read', 'edit'] });
    await expect(run()).resolves.toMatchObject({ error: { code: 'permission_denied' } });
    c.grant({ ...grant, actions: ['read', 'draft_read', 'edit'] });
    await expect(run(args, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
    await expect(run({ ...args, localVersion: args.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
    await expect(run({ ...args, plan: { ...args.plan, source: 'other' } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    await expect(run({ ...args, plan: { ...args.plan, move: { ...move, to: 0 } } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    expect(apply).not.toHaveBeenCalled();
    const first = await run();
    expect(first.state).toBe('draft_applied');
    expect(c.session.draft.content).toMatchObject({ source: '前文\n\n| B | A |\n| ---: | :--- |\n| 1 | a |\n| 2 | b |\n\n保留  ' });
    expect(await run()).toEqual(first);
    const task = { projectId: null, operationId: args.operationId };
    expect((await c.service.run('operations_get', task)).state).toBe('draft_applied');
    expect((await c.service.run('operations_retry', task)).state).toBe('draft_applied');
    await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({ state: 'conflict' });
    expect(apply).toHaveBeenCalledOnce();
  } finally { detach(); }
});
