import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState, Transaction } from '@codemirror/state';
import { expect, it } from 'vitest';
import { emptyWritingLine, fenceWritingLine, nextWritingFence } from './writingAssistTarget';

function at(source: string, line: number) {
  const extensions = markdown({ base: markdownLanguage, addKeymap: false });
  const state = EditorState.create({ doc: source, extensions });
  return state.update({ selection: { anchor: state.doc.line(line).to } }).state;
}

it('offers the toolbar on an actual empty top-level line, but not inside continued blocks or metadata', () => {
  expect(emptyWritingLine(at('# title\n\nbody', 2))?.number).toBe(2);
  expect(emptyWritingLine(at('```\n```\n', 3))?.number).toBe(3);
  expect(emptyWritingLine(at('# title\n  \nbody', 2))).toBeNull();
  expect(emptyWritingLine(at('- first\n\n- second', 2))).toBeNull();
  expect(emptyWritingLine(at('    first\n\n    second', 2))).toBeNull();
  expect(emptyWritingLine(at('```js\n\nbody\n```', 2))).toBeNull();
  expect(emptyWritingLine(at('```js\nbody\n', 3))).toBeNull();
  expect(emptyWritingLine(at('---\nalpha: 1\n\nbeta: 2\n---\nbody', 3))).toBeNull();
});

it('completes only a real opening mark, not a closing, nested or look-alike fence', () => {
  expect(fenceWritingLine(at('```js\n\nbody', 1))?.query).toBe('js');
  for (const [doc, line] of [
    ['````\n```js\n````', 2], ['```js\n```', 2], ['```js\n```\n', 2],
    ['- item\n\n  ```js', 3], ['https://example.invalid/```js', 1], ['````js', 1],
    ['---\n```js\n---\nbody', 2],
  ] as const) expect(fenceWritingLine(at(doc, line)), doc).toBeNull();
});

it('requires typing the third tick; paste, selection and composition cannot arm or carry a candidate', () => {
  const state = at('``\nfollowing', 1);
  const type = (userEvent: string) => state.update({ changes: { from: 2, insert: '`' }, selection: { anchor: 3 },
    annotations: Transaction.userEvent.of(userEvent) });
  const typed = type('input.type');
  expect(nextWritingFence(null, [typed])).toBe(0);
  expect(nextWritingFence(null, [type('input.paste')])).toBeNull();
  expect(nextWritingFence(null, [type('input.type.compose')])).toBeNull();
  expect(nextWritingFence(0, [typed.state.update({ selection: { anchor: 0 } })])).toBeNull();
  expect(nextWritingFence(0, [typed.state.update({ changes: { from: 5, insert: 'X' },
    annotations: Transaction.userEvent.of('input.type') })])).toBeNull();
});
