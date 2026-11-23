import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { markdownImageDescriptor, markdownImageTool } from './markdownImageTool';
import { markdownImageQueryDescriptor } from './markdownImageQueryTool';
it('freezes separate image tool descriptors without extending legacy envelopes', () => {
  const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  for (const descriptor of [markdownImageDescriptor(), markdownImageQueryDescriptor()]) {
    expect({ name: descriptor.name, input: digest(descriptor.inputSchema), output: digest(descriptor.outputSchema), annotations: descriptor.annotations }).toMatchSnapshot();
  }
  const args = { projectId: null, noteId: crypto.randomUUID(), sessionId: crypto.randomUUID(), operationId: crypto.randomUUID(), expectedRevision: 1, localVersion: 0,
    plan: { source: '![x](mosaicmind-resource:12345678-1234-1234-1234-123456789abc)', imageFrom: 0, action: { kind: 'set', presentation: { width: '320px', align: 'center' } } } };
  expect(markdownImageTool.input.safeParse(args).success).toBe(true);
  expect(markdownImageTool.input.safeParse({ ...args, plan: { ...args.plan, action: { kind: 'set', presentation: { width: '320px', align: 'float-left' } } } }).success).toBe(false);
  expect(markdownImageTool.input.safeParse({ ...args, grant: 'all' }).success).toBe(false);
  expect(markdownImageTool.input.safeParse({ ...args, plan: { ...args.plan, action: { kind: 'set', presentation: { width: '320px', align: 'center', path: 'C:/secret' } } } }).success).toBe(false);
});

it('does not accept replacement IDs, receipt claims or local paths in the frozen tool', () => {
  const base = { projectId: null, noteId: crypto.randomUUID(), sessionId: crypto.randomUUID(), operationId: crypto.randomUUID(), expectedRevision: 1, localVersion: 0 };
  for (const replacement of [{ resourceId: crypto.randomUUID() }, { receipt: { image: true } }, { path: 'C:/outside.png' }]) {
    expect(markdownImageTool.input.safeParse({ ...base, plan: { source: '', imageFrom: 0, action: { kind: 'replace', ...replacement } } }).success).toBe(false);
  }
});

it('does not expose a crop rectangle or derivative write via the frozen image tool', () => {
  const args = { projectId: null, noteId: crypto.randomUUID(), sessionId: crypto.randomUUID(), operationId: crypto.randomUUID(), expectedRevision: 1, localVersion: 0,
    plan: { source: '', imageFrom: 0, action: { kind: 'crop', rect: { x: 0, y: 0, width: 10, height: 10 } } } };
  expect(markdownImageTool.input.safeParse(args).success).toBe(false);
});
