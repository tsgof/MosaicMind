import { expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { planMarkdownImage, queryMarkdownImages } from '../editor/markdownImages';
import { attachMarkdownEditor } from './editorPort';
import { validateSourcePatches, type SourcePatch } from './markdownPatch';
import { planMarkdownImageStyle } from './markdownImageStyle';
import { runImageStyles, runImageStyleSet } from './markdownImageStyleTool';
import { dispose, setup } from './service.fixtures';

const image = '![图][shared]';
const original = `${image}\r\n\r\n${image}\r\n\r\n[shared]: mosaicmind-resource:12345678-1234-1234-1234-123456789abc "保留"\r\n`;
const action = { kind: 'decoration', name: 'radius', enabled: true } as const;
function applySourcePatches(source: string, patches: readonly SourcePatch[]) {
  validateSourcePatches(source, patches);
  return [...patches].reverse().reduce((text, patch) => text.slice(0, patch.from) + patch.insert + text.slice(patch.to), source);
}

it('changes only one reference, preserving its raw label, shared definition and CRLF', () => {
  const decorated = applySourcePatches(original, planMarkdownImageStyle({ source: original, imageFrom: 0, action }).patches);
  expect(decorated).toBe(`:image[${image}]{align="inline" decoration="radius"}` + original.slice(image.length));
  const sized = applySourcePatches(decorated, planMarkdownImage({ source: decorated, imageFrom: 0,
    action: { kind: 'set', presentation: { width: '200px', align: 'center' } } }));
  expect(queryMarkdownImages(sized).map(item => item.presentation)).toEqual([
    { width: '200px', align: 'center', decoration: 'radius' }, { width: null, align: 'inline' },
  ]);
  expect(applySourcePatches(decorated, planMarkdownImageStyle({ source: decorated, imageFrom: 0, action: { ...action, enabled: false } }).patches)).toBe(original);
  expect(() => planMarkdownImageStyle({ source: original, imageFrom: 1, action })).toThrow();
});

it('enforces grants and fixed snapshots and returns the original receipt on replay', async () => {
  const c = await setup();
  c.store.getState().edit({ ...c.session.draft, content: markdownContent(original) });
  dispose.push(attachMarkdownEditor(c.store, { patch(patches) {
    const draft = c.session.draft;
    if (draft.content.format !== 'markdown') return false;
    c.store.getState().edit({ ...draft, content: markdownContent(applySourcePatches(draft.content.source, patches)) });
    return true;
  } }));
  const { operationId, ...snapshot } = c.args();
  const request = { ...snapshot, operationId, plan: { source: original, imageFrom: 0, action } };
  const run = (input = request, signal?: AbortSignal) => runImageStyleSet(c.service.run, input, signal);
  const query = () => runImageStyles(c.service.run, snapshot);
  const grant = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
  c.grant({ ...grant, actions: ['read'] });
  await expect(query()).resolves.toMatchObject({ result: { error: { code: 'permission_denied' } }, images: [] });
  c.grant({ ...grant, actions: ['read', 'draft_read'] });
  expect((await query()).images).toHaveLength(2);
  await expect(run({ ...request, operationId: crypto.randomUUID() })).resolves.toMatchObject({ error: { code: 'permission_denied' } });
  c.grant({ ...grant, actions: ['read', 'draft_read', 'edit'] });
  await expect(run(request, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
  await expect(run({ ...request, plan: { ...request.plan, source: original + 'mismatch' } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
  expect(c.session.draft.content).toEqual(markdownContent(original));
  const receipt = await run();
  expect(receipt).toMatchObject({ state: 'draft_applied', operationId });
  await expect(run()).resolves.toEqual(receipt);
  await expect(run({ ...request, operationId: crypto.randomUUID() })).resolves.toMatchObject({ state: 'conflict' });
  const after = c.args();
  const actual = await runImageStyles(c.service.run, { ...snapshot, localVersion: after.localVersion, expectedRevision: after.expectedRevision });
  expect(actual.images.map(item => item.presentation.decoration)).toEqual(['radius', undefined]);
});
