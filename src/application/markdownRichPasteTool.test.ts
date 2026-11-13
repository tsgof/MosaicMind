import { expect, it } from 'vitest';
import Ajv2020 from 'ajv/dist/2020.js';
import { markdownRichPasteDescriptor, markdownRichPasteTool } from './markdownRichPasteTool';

it('freezes a separate rich paste envelope with bounded explicit HTML and no clipboard/file authority', () => {
  const descriptor = markdownRichPasteDescriptor(), ajv = new Ajv2020({ strict: false });
  expect(descriptor.name).toBe('markdown_rich_paste_v1');
  expect(() => ajv.compile(descriptor.inputSchema)).not.toThrow();
  expect(() => ajv.compile(descriptor.outputSchema)).not.toThrow();
  const args = { projectId: null, noteId: crypto.randomUUID(), sessionId: crypto.randomUUID(), localVersion: 0, expectedRevision: 1, operationId: crypto.randomUUID(),
    plan: { source: '目标', from: 0, to: 2, html: '<b>替换</b>', eol: 'lf' } };
  expect(markdownRichPasteTool.input.safeParse(args).success).toBe(true);
  expect(markdownRichPasteTool.input.safeParse({ ...args, confirmed: true }).success).toBe(false);
  expect(markdownRichPasteTool.input.safeParse({ ...args, plan: { ...args.plan, file: 'C:/secret' } }).success).toBe(false);
  expect(markdownRichPasteTool.input.safeParse({ ...args, plan: { ...args.plan, html: undefined, clipboard: true } }).success).toBe(false);
  expect({ input: descriptor.inputSchema, output: descriptor.outputSchema, annotations: descriptor.annotations }).toMatchSnapshot();
});
