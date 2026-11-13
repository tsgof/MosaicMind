import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { markdownTableDescriptor, markdownTableTool } from './markdownTableTool';
import { markdownTableQueryDescriptor } from './markdownTableQueryTool';

it('freezes the independent table descriptor and rejects injected authority or actions', () => {
  const descriptor = markdownTableDescriptor();
  const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  expect({ name: descriptor.name, input: digest(descriptor.inputSchema), output: digest(descriptor.outputSchema), annotations: descriptor.annotations }).toMatchSnapshot();
  const args = { projectId: null, noteId: crypto.randomUUID(), sessionId: crypto.randomUUID(), operationId: crypto.randomUUID(), expectedRevision: 1, localVersion: 0,
    plan: { source: '| A |\n| --- |', tableFrom: 0, actions: [{ kind: 'set_cell', row: 0, column: 0, value: 'B' }] } };
  expect(markdownTableTool.input.safeParse(args).success).toBe(true);
  expect(markdownTableTool.input.safeParse({ ...args, grant: 'all' }).success).toBe(false);
  expect(markdownTableTool.input.safeParse({ ...args, plan: { ...args.plan, actions: [{ kind: 'invoke', command: 'write_file' }] } }).success).toBe(false);
});
it('freezes the bounded table query descriptor independently of legacy envelopes', () => {
  const descriptor = markdownTableQueryDescriptor();
  const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  expect({ name: descriptor.name, input: digest(descriptor.inputSchema), output: digest(descriptor.outputSchema), annotations: descriptor.annotations }).toMatchSnapshot();
});
