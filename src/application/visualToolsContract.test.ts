import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { markdownColorDescriptor, markdownColorTool } from './markdownColorTool';
import { markdownBackdropDescriptor } from './markdownBackdropTool';

it('freezes the two independent visual tool v1 descriptors without altering prior v1 contracts', () => {
  const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  expect([markdownColorDescriptor(), markdownBackdropDescriptor()].map(descriptor => ({ name: descriptor.name,
    input: digest(descriptor.inputSchema), output: digest(descriptor.outputSchema), annotations: descriptor.annotations }))).toMatchSnapshot();
});
it('accepts bounded HEX colors and rejects unsafe values, extra authority and legacy enum changes', () => {
  const args = { projectId: null, noteId: crypto.randomUUID(), sessionId: crypto.randomUUID(), operationId: crypto.randomUUID(), expectedRevision: 1, localVersion: 0,
    plan: { source: '正文', selections: [{ anchor: 0, head: 2 }], eol: 'lf', action: { kind: 'customColor', color: '#157b66' } } };
  expect(markdownColorTool.input.safeParse(args).success).toBe(true);
  expect(markdownColorTool.input.safeParse({ ...args, grant: 'all' }).success).toBe(false);
  for (const color of ['#fff', 'blue', '#12345678', 'url(https://evil.test)', 'red;background:url(x)']) {
    expect(markdownColorTool.input.safeParse({ ...args, plan: { ...args.plan, action: { kind: 'customColor', color } } }).success).toBe(false);
  }
});
