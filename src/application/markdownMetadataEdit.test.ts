import { expect, it } from 'vitest';
import { planMarkdownMetadataEdit, queryMarkdownMetadata } from './markdownMetadataEdit';
import { analyzeMarkdown } from '../services/markdownPipeline';

const source = '\ufeff---  \r\n# published by us\r\ntitle:  \'Old value\'  # keep spacing\r\ndraft: false\r\nweight: 1.0\r\ntags: [one, two]\r\nextras:\r\n  inner: keep me\r\ncommentary: |\r\n  title: not a target\r\n... \r\n\r\n# Body 🧩';
const apply = (input: string, key: string, value: string) => {
  const patch = planMarkdownMetadataEdit(input, key, value);
  if (!patch) return input;
  expect(input.slice(patch.from, patch.to)).toBe(patch.expected);
  return input.slice(0, patch.from) + patch.insert + input.slice(patch.to);
};

it('changes one scalar without altering UTF-16 ranges, BOM, CRLF, comments, delimiters or other fields', () => {
  expect(queryMarkdownMetadata(source)).toEqual([
    { key: 'title', kind: 'text', value: 'Old value' }, { key: 'draft', kind: 'boolean', value: 'false' }, { key: 'weight', kind: 'number', value: '1.0' },
  ]);
  const next = apply(source, 'title', "Writer's note 🧩");
  expect(next).toBe(source.replace("'Old value'", "'Writer''s note 🧩'"));
  expect(apply(source, 'draft', 'true')).toBe(source.replace('draft: false', 'draft: true'));
  expect(apply(source, 'weight', '2.5')).toBe(source.replace('weight: 1.0', 'weight: 2.5'));
  expect(planMarkdownMetadataEdit(source, 'title', 'Old value')).toBeNull();
  const { ast } = analyzeMarkdown(next);
  expect(ast.children[0]).toMatchObject({ type: 'frontMatter', position: { start: { offset: 1 } } });
  expect(ast.children[1]).toMatchObject({ type: 'heading', position: { start: { offset: next.indexOf('# Body') } } });
});

it.each(['true', 'x # not a comment', '[]', ': risky', '', ' leading '])('keeps an edited plain field a string: %j', value => {
  const before = '---\ntitle: Old  # untouched\nkey: After\n---\nBody';
  const revised = apply(before, 'title', value);
  expect(revised).toBe(before.replace('Old', JSON.stringify(value)));
  expect(queryMarkdownMetadata(revised)[0]).toEqual({ key: 'title', kind: 'text', value });
});

it('keeps quoted fields quoted, and rejects non-scalar and invalid typed input', () => {
  const before = '---\ntitle: "My \\"document\\""\nflag: true\nweight: 10\n---';
  expect(apply(before, 'title', 'New "document"')).toBe(before.replace('My ', 'New '));
  expect(() => planMarkdownMetadataEdit(source, 'tags', 'three')).toThrow(/不能/);
  expect(() => planMarkdownMetadataEdit(source, 'draft', 'yes')).toThrow(/true/);
  expect(() => planMarkdownMetadataEdit(source, 'weight', '1e500')).toThrow(/无法安全/);
  expect(() => planMarkdownMetadataEdit(source, 'title', 'line\nsecond key: injected')).toThrow(/单行/);
});

it.each([
  '---\ntitle: first\ntitle: second\n---', '---\n{title: value}\n---', '---\n<<: {title: value}\ntitle: first\n---',
  '+++\ntitle = "TOML"\n+++', '---\ntitle: Unclosed\n', '---\ntitle: [broken\n---',
])('rejects ambiguous, unsupported or malformed front matter: %j', value => {
  expect(() => queryMarkdownMetadata(value)).toThrow();
});

it('does not offer aliased, anchored, nested or multiline values as fields', () => {
  const value = '---\nshared: &x fixed\ncopy: *x\nlist: [1, 2]\nmultiline: "Line 1\n  Line 2"\nvalid: unchanged\n---';
  expect(queryMarkdownMetadata(value)).toEqual([{ key: 'valid', kind: 'text', value: 'unchanged' }]);
  expect(apply(value, 'valid', 'changed')).toBe(value.replace('valid: unchanged', 'valid: changed'));
});
