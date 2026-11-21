import { expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { attachMarkdownEditor } from './editorPort';
import { runMarkdownCodeLanguageQuery, runMarkdownCodeLanguageSet } from './markdownCodeLanguageTool';
import { dispose, setup } from './service.fixtures';

const base = '# 🧩\r\n\r\n```js title=demo\r\nKEEP-EXACT-CODE\r\n```\r\n\r\n```mermaid\r\nflowchart LR\r\n```\r\n';
async function prepared(source = base) {
  const c = await setup();
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
  const { operationId, ...snapshot } = c.args();
  return { ...c, snapshot, operationId };
}

it('queries closed block ranges without sending code, pages by UTF-16 offset and refuses unauthorized draft read', async () => {
  const text = base + Array.from({ length: 64 }, (_, k) => `\r\n~~~py\r\n秘密 ${k}\r\n~~~\r\n`).join('');
  const c = await prepared(text);
  const query = (sourceOffset = 0) => runMarkdownCodeLanguageQuery(c.service.run, { ...c.snapshot, sourceOffset });
  const result = await query();
  const blockFrom = text.indexOf('```js');
  expect(result.blocks).toHaveLength(64);
  expect(result.blocks[0]).toEqual({
    id: `${c.snapshot.sessionId}:${c.snapshot.localVersion}:${blockFrom}`,
    blockFrom,
    from: blockFrom + 3,
    to: blockFrom + 5,
    expected: 'js',
  });
  expect(JSON.stringify(result)).not.toMatch(/KEEP-EXACT-CODE|秘密|mermaid/u);
  expect((await query(result.nextSourceOffset!)).blocks).toMatchObject([{ expected: 'py' }]);
  c.grant({ clientId: 'trusted-pipe-id', projectId: null, objects: 'all', actions: ['read'] });
  await expect(query()).resolves.toMatchObject({ result: { error: { code: 'permission_denied' } }, blocks: [] });
});

it('enforces explicit scope, snapshots, cancellation, no-op and original operation receipt', async () => {
  const c = await prepared();
  dispose.push(
    attachMarkdownEditor(c.store, {
      patch(patches) {
        const draft = c.session.draft;
        if (draft.content.format !== 'markdown') return false;
        let result = draft.content.source;
        for (const { from, to, insert } of [...patches].reverse())
          result = result.slice(0, from) + insert + result.slice(to);
        c.store.getState().edit({ ...draft, content: markdownContent(result) });
        return true;
      },
    }),
  );
  const plan = { source: base, blockFrom: base.indexOf('```js'), expected: 'js', language: 'cplusplus' };
  const args = { ...c.snapshot, operationId: c.operationId, plan };
  const run = (request = args, signal?: AbortSignal) => runMarkdownCodeLanguageSet(c.service.run, request, signal);
  const invalid = { error: { code: 'invalid_arguments' } };
  await expect(run({ ...args, plan: { ...plan, language: 'mermaid' } })).resolves.toMatchObject(invalid);
  await expect(run({ ...args, plan: { ...plan, language: 'js' } })).resolves.toMatchObject(invalid);
  await expect(run({ ...args, plan: { ...plan, source: base + 'changed' } })).resolves.toMatchObject(invalid);
  await expect(run({ ...args, localVersion: args.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
  await expect(run(args, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
  const grant = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
  c.grant({ ...grant, actions: ['read', 'draft_read'] });
  await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({
    error: { code: 'permission_denied' },
  });
  expect(c.session.draft.content).toEqual(markdownContent(base));
  c.grant({ ...grant, actions: ['read', 'draft_read', 'edit'] });
  const receipt = await run();
  expect(receipt).toMatchObject({ state: 'draft_applied', operationId: args.operationId });
  expect(c.session.draft.content).toEqual(markdownContent(base.replace('js title=demo', 'cplusplus title=demo')));
  await expect(run()).resolves.toEqual(receipt);
  await expect(run({ ...args, operationId: crypto.randomUUID() })).resolves.toMatchObject({ state: 'conflict' });
});
