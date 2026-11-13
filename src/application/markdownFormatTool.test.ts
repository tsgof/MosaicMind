import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { markdownFormatDescriptor, markdownFormatTool } from './markdownFormatTool';

it('freezes the independent formatting descriptor without changing legacy v1 snapshots', () => {
  const descriptor = markdownFormatDescriptor();
  const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  expect({ name: descriptor.name, input: digest(descriptor.inputSchema), output: digest(descriptor.outputSchema), annotations: descriptor.annotations }).toMatchSnapshot();
});
it('rejects unknown actions, extra authority and unsafe color/size arguments', () => {
  const args = { projectId: null, noteId: crypto.randomUUID(), sessionId: crypto.randomUUID(), operationId: crypto.randomUUID(), expectedRevision: 1, localVersion: 0,
    plan: { source: '正文', selections: [{ anchor: 0, head: 2 }], eol: 'lf', action: { kind: 'color', color: 'blue' } } };
  expect(markdownFormatTool.input.safeParse(args).success).toBe(true);
  expect(markdownFormatTool.input.safeParse({ ...args, grant: 'all' }).success).toBe(false);
  for (const action of [{ kind: 'color', color: 'url(https://evil.test)' }, { kind: 'size', size: '9999' }, { kind: 'invoke', command: 'write_file' }]) {
    expect(markdownFormatTool.input.safeParse({ ...args, plan: { ...args.plan, action } }).success).toBe(false);
  }
});
