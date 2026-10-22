import { describe, expect, it } from 'vitest';
import { legacyMarkdown } from './legacyMarkdown';
import { analyzeMarkdown } from './markdownPipeline';
import type { NoteDocument } from '../domain/notes';

describe('explicit legacy Markdown copies', () => {
  it('preserves literal block markers, entities, Unicode and hard breaks without mutating the legacy document', () => {
    const text = '# literal &copy; 🧩 e\u0301';
    const document: NoteDocument = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }, { type: 'hardBreak' }, { type: 'text', text: '12. literal' }] }] };
    const original = structuredClone(document), source = legacyMarkdown(document);
    const ast = analyzeMarkdown(source).ast;
    expect(ast.children[0]?.type).toBe('paragraph');
    expect(ast.children[0]).toMatchObject({ children: [{ type: 'text', value: text }, { type: 'break' }, { type: 'text', value: '12. literal' }] });
    expect(document).toEqual(original);
  });
  it('keeps nested list structure and chooses a safe fence for code containing backticks', () => {
    const document: NoteDocument = { type: 'doc', content: [
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: '父项' }] }, { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: '子项' }] }] }] }] }] },
      { type: 'codeBlock', content: [{ type: 'text', text: '```\nconst 中文 = 1;\n' }] },
    ] };
    const ast = analyzeMarkdown(legacyMarkdown(document)).ast;
    expect(ast.children[0]).toMatchObject({ type: 'list', ordered: false, children: [{ type: 'listItem', children: [{ type: 'paragraph' }, { type: 'list', ordered: true, start: 3 }] }] });
    expect(ast.children[1]).toMatchObject({ type: 'code', value: '```\nconst 中文 = 1;\n' });
  });
});
