import { describe, expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { runMarkdownListTextQuery, runMarkdownListTextSet } from './markdownListTextTool';
import { attachMarkdownEditor } from './editorPort';
import { dispose, setup } from './service.fixtures';

const source = '🧩\r\n\r\n- **保留格式**\r\n- [X] 完成\r\n- 相邻\r\n';
const actions = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
async function scenario(text = source) {
  const c = await setup();
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(text) });
  const { operationId, ...snapshot } = c.args();
  return { ...c, snapshot, operationId, source: () => c.session.draft.content };
}

describe('versioned list-text tools', () => {
  it('paginates eligible items by UTF-16 location and requires draft read access', async () => {
    const text = source + Array.from({ length: 65 }, (_, n) => `- 文字 ${n}\r\n`).join('');
    const c = await scenario(text);
    const query = (sourceOffset = 0) => runMarkdownListTextQuery(c.service.run, { ...c.snapshot, sourceOffset });
    const first = await query();
    const itemFrom = text.indexOf('- [X]');
    const from = text.indexOf('完成');
    expect(first.items).toHaveLength(64);
    expect(first.items[0]).toEqual({
      id: `${c.snapshot.sessionId}:${c.snapshot.localVersion}:${itemFrom}`,
      itemFrom,
      from,
      to: from + 2,
      expected: '完成',
      checked: true,
    });
    expect((await query(first.nextSourceOffset!)).items.map((item) => item.expected)).toEqual([
      '文字 62',
      '文字 63',
      '文字 64',
    ]);
    c.grant({ ...actions, actions: ['read'] });
    await expect(query()).resolves.toMatchObject({ result: { error: { code: 'permission_denied' } }, items: [] });
  });

  it('writes only one eligible item, rejects cancelled and stale attempts and replays one original receipt', async () => {
    const c = await scenario();
    dispose.push(
      attachMarkdownEditor(c.store, {
        patch(patches) {
          const current = c.source();
          if (current.format !== 'markdown') return false;
          let next = current.source;
          for (const patch of [...patches].reverse())
            next = next.slice(0, patch.from) + patch.insert + next.slice(patch.to);
          c.store.getState().edit({ ...c.session.draft, content: markdownContent(next) });
          return true;
        },
      }),
    );
    const plan = { source, itemFrom: source.indexOf('- [X]'), expected: '完成', text: '完成更新' };
    const args = { ...c.snapshot, operationId: c.operationId, plan };
    const run = (params = args, signal?: AbortSignal) => runMarkdownListTextSet(c.service.run, params, signal);
    await expect(run({ ...args, plan: { ...plan, source: '不匹配' } })).resolves.toMatchObject({
      error: { code: 'invalid_arguments' },
    });
    await expect(run({ ...args, plan: { ...plan, text: '[链接](#target)' } })).resolves.toMatchObject({
      error: { code: 'invalid_arguments' },
    });
    await expect(run({ ...args, localVersion: args.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
    await expect(run(args, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
    c.grant({ ...actions, actions: ['read', 'draft_read'] });
    await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({
      error: { code: 'permission_denied' },
    });
    expect(c.source()).toEqual(markdownContent(source));
    c.grant({ ...actions, actions: ['read', 'draft_read', 'edit'] });
    const receipt = await run();
    expect(receipt).toMatchObject({ state: 'draft_applied', operationId: c.operationId });
    expect(c.source()).toEqual(markdownContent(source.replace('- [X] 完成', '- [X] 完成更新')));
    await expect(run()).resolves.toEqual(receipt);
    await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({ state: 'conflict' });
  });
});
