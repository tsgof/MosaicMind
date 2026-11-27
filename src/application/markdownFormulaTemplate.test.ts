import { expect, it } from 'vitest';
import katex from 'katex';
import { formulaTemplateCategories } from '../domain/markdownFormulaTemplates';
import { planMarkdownFormulaTemplate } from './markdownFormulaTemplate';

function plan(source: string, anchor: number, head = anchor, templateId = 'identity-matrix', eol: 'lf' | 'crlf' = 'lf') {
  return planMarkdownFormulaTemplate({ source, anchor, head, templateId, eol });
}

it('previews and inserts every catalog entry without copying preview assets', () => {
  const entries = formulaTemplateCategories.flatMap(category => category.sections.flatMap(section => section.groups.flatMap(group => group.items)));
  expect(entries).toHaveLength(78);
  expect(new Set(entries.map(item => item.id)).size).toBe(entries.length);
  for (const entry of entries) {
    expect(katex.renderToString(entry.latex, { throwOnError: true, trust: false })).toContain('class="katex"');
    expect(plan('', 0, 0, entry.id).patch.insert).toContain(entry.latex);
  }
});

it('inserts after the selection, preserves BOM and CRLF, and gives the UI normalized selection offsets', () => {
  const source = '\ufeff甲🧩乙\r\n\r\n后文';
  const { patch, caretFromInsertion, selectionEndFromInsertion } = plan(source, 5, 1, 'identity-matrix', 'crlf');
  expect(patch).toMatchObject({ from: 5, to: 5, expected: '' });
  expect(patch.insert).not.toMatch(/(?<!\r)\n/u);
  expect(patch.insert.replaceAll('\r\n', '\n').slice(caretFromInsertion, selectionEndFromInsertion)).toMatch(/^\\begin\{pmatrix\}[\s\S]*\\end\{pmatrix\}$/u);
  expect(source.slice(0, patch.from) + patch.insert + source.slice(patch.to)).toMatch(/^\ufeff甲🧩乙\r\n\r\n\$\$[\s\S]*后文$/u);
  expect(plan('\ufeff', 0, 0, 'times').patch.from).toBe(1);
});

it('rejects nested formulas, code, links, front matter and invalid UTF-16 ranges', () => {
  for (const [source, position] of [['a $x+1$ b', 5], ['```js\nabc\n```', 8], ['`code`', 2], ['[link](https://example.test)', 3], ['---\na: b\n---\n', 5], ['🧩', 1], ['# Heading', 4], ['Before **strong** after', 12]] as const)
    expect(() => plan(source, position)).toThrow();
  expect(() => plan('text', 4, 4, '__missing__')).toThrow();
  expect(plan('$a$ and $b$', 3, 3, 'times').patch.insert).toBe(' $\\times$');
});
