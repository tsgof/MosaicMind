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
  expect(markdownImageTool.input.safeParse({ ...args, grant: 'all' }).success).toBe(false);
  expect(markdownImageTool.input.safeParse({ ...args, plan: { ...args.plan, action: { kind: 'set', presentation: { width: '320px', align: 'center', path: 'C:/secret' } } } }).success).toBe(false);
});
