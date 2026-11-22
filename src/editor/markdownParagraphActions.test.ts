import { describe, expect, it } from 'vitest';
import { validateSourcePatches } from '../application/markdownPatch';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { paragraphAt, paragraphBlocks, prepareParagraphAction, type ParagraphAction } from './markdownParagraphActions';

function perform(source: string, at: number, action: ParagraphAction | { destination: number }, eol: '\n' | '\r\n' = '\n') {
  const blocks = paragraphBlocks(source, analyzeMarkdown(source, 'references').ast)!;
  const result = prepareParagraphAction(source, blocks, paragraphAt(blocks, at), action, eol);
  if (!result || !result.preservesBlocks(analyzeMarkdown(result.next, 'references').ast)) return null;
  const { patch } = result;
  validateSourcePatches(source, [patch]);
  return source.slice(0, patch.from) + patch.insert + source.slice(patch.to);
}

describe('source paragraph actions', () => {
  it('swaps complete CRLF paragraphs, preserving indentation, hard breaks, BOM, gaps and the tail', () => {
    const a = '  Alpha **格式**  \r\n第二行😀  ',
      b = 'Beta\t',
      gap = '\r\n  \r\n\r\n',
      tail = '\r\n\r\n# Untouched\r\n';
    const source = '\ufeff' + a + gap + b + tail;
    const moved = '\ufeff' + b + gap + a + tail;
    expect(perform(source, source.indexOf('第二'), 'down', '\r\n')).toBe(moved);
    expect(perform(moved, moved.indexOf('第二'), 'up', '\r\n')).toBe(source);
  });
  it('copies the chosen exact paragraph, not the first matching text', () => {
    const source = 'Same  \n\nMiddle\n\nSame  ';
    expect(perform(source, source.lastIndexOf('Same'), 'duplicate')).toBe('Same  \n\nMiddle\n\nSame  \n\nSame  ');
    expect(perform(source, source.lastIndexOf('Same'), 'delete')).toBe('Same  \n\nMiddle\n\n');
  });
  it('deletes just the paragraph and its line terminator', () => {
    const source = '---\ntitle: X\n---\n\nFirst\n\n  Delete me  \nsecond line\n\nLast\n';
    expect(perform(source, source.indexOf('Delete'), 'delete')).toBe('---\ntitle: X\n---\n\nFirst\n\n\nLast\n');
    expect(perform('Only\n', 0, 'delete')).toBe('');
    expect(perform('\ufeffOnly', 1, 'delete')).toBe('\ufeff');
  });
  it('does not cross different block types or enable operations inside nested blocks', () => {
    const source = 'Before\n\n# Heading\n\n- inside list\n\n> inside quote\n\n```txt\ninside fence\n```\n\nAfter';
    expect(perform(source, 0, 'down')).toBeNull();
    expect(perform(source, source.indexOf('After'), 'up')).toBeNull();
    for (const text of ['Heading', 'inside list', 'inside quote', 'inside fence']) {
      expect(perform(source, source.indexOf(text), 'duplicate')).toBeNull();
    }
  });
  it('does not normalize mixed separators or commit an identical swap', () => {
    expect(perform('A\r\n\nB', 0, 'down', '\r\n')).toBeNull();
    expect(perform('A\n\nA', 0, 'down')).toBeNull();
  });
});


describe('drag and conversion range guards', () => {
  it('rotates complete paragraphs without transferring their positional blank-line gaps', () => {
    const source = '\ufeffAlpha  \r\n \r\nBeta\r\n\r\n\r\nGamma\r\n\r\n# Tail\r\n';
    const moved = '\ufeffBeta\r\n \r\nGamma\r\n\r\n\r\nAlpha  \r\n\r\n# Tail\r\n';
    expect(perform(source, 1, { destination: 2 }, '\r\n')).toBe(moved);
    expect(perform(moved, moved.indexOf('Alpha'), { destination: 0 }, '\r\n')).toBe(source);
    expect(perform('A\n\n> Quote\n\nB', 0, { destination: 2 })).toBeNull();
  });
  it('converts only a plain root paragraph or an explicit one-paragraph quote, preserving line bytes', () => {
    const source = '\ufeffAlpha **粗体**  \r\n第二行 😀\r\n\r\nOther';
    const quote = '\ufeff> Alpha **粗体**  \r\n> 第二行 😀\r\n\r\nOther';
    expect(perform(source, 1, 'to-quote', '\r\n')).toBe(quote);
    expect(perform(quote, 1, 'to-paragraph', '\r\n')).toBe(source);
    for (const quote of ['> A\nB', '> A\n> > B', '> A\n>\n> B', '> - item', '> [!NOTE]\n> Body']) {
      expect(perform(quote, 0, 'to-paragraph')).toBeNull();
    }
  });
});
